// Rules of the Fitness sync, run against the real STRONG engine with a stand-in server.
// "Other device" is simulated by writing straight to the stand-in.
import { api, initData } from '../../src/strong/api';
import { MemoryStorage, exportBytes, flush } from '../../src/strong/db/sqlite';
import * as cloud from '../../src/strong/cloud';
import { stableId, garminType, sessionMinutes } from '../../src/strong/bridge.pure';

let passed = 0, failed = 0;
const ok = (c: any, name: string, extra = '') => { if (c) { passed++; console.log(`  ✓ ${name}`); } else { failed++; console.log(`  ✗ ${name} ${extra}`); } };
const names = async () => (await api.exercises.list()).map((e) => e.name);
const add = (name: string) => api.exercises.create({ name, muscle: 'chest', equipment: 'machine' });
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

function fakeServer() {
  let row: any = null, online = true, signedIn = true, raceOnce = false; const photos = new Map<string, any>(); let puts = 0;
  const remote: cloud.Remote = {
    async ready() { return signedIn; },
    async head() { if (!online) throw new Error('offline'); return row ? { version: row.version, device: row.device, updated_at: row.updated_at, bytes: row.bytes } : null; },
    async get() { if (!online) throw new Error('offline'); return row ? { ...row } : null; },
    async put(base, p) {
      if (!online) throw new Error('offline'); puts++;
      if (raceOnce) { raceOnce = false; row = { ...row, version: row.version + 1, device: 'Mac' }; }
      if (base === 0) { if (row) return 'conflict'; row = { ...p, version: 1 }; return 1; }
      if (!row || row.version !== base) return 'conflict'; row = { ...p, version: base + 1 }; return base + 1;
    },
    async force(version, p) { row = { ...p, version }; },
    async photoPut(key, mime, data, bytes) { if (!online) throw new Error('offline'); photos.set(key, { mime, data, bytes }); },
    async photoGet(key) { if (!online) throw new Error('offline'); return photos.get(key) || null; },
    async photoDel(key) { photos.delete(key); },
  };
  return { remote, photos, get row() { return row; }, get puts() { return puts; },
    async otherDeviceSaves(bytes: Uint8Array, device = 'Mac') { const p = await cloud.pack(bytes); row = { ...p, bytes: bytes.length, device, updated_at: new Date().toISOString(), version: (row?.version || 0) + 1 }; },
    setOnline(v: boolean) { online = v; }, setSignedIn(v: boolean) { signedIn = v; }, raceNextPut() { raceOnce = true; } };
}

(async () => {
  const storage = new MemoryStorage(), srv = fakeServer();
  cloud._reset(); cloud.setRemote(srv.remote);
  const store = cloud.photoStore();
  await cloud.quiet(() => initData({ storage, photoStore: store }));
  cloud.start(); await cloud.check();

  console.log('1. Packing');
  const big = exportBytes(), packed = await cloud.pack(big);
  ok(packed.enc === 'gz' && packed.data.length < big.length / 2, `database is gzipped before upload (${big.length} → ${Math.round(packed.data.length * 0.75)} bytes)`);
  ok(same(await cloud.unpack(packed.data, packed.enc), big), 'unpacks to the identical file');

  console.log('2. Start-up housekeeping is not "your change"');
  ok(!cloud.cloudState().dirty && srv.row === null && srv.puts === 0, 'opening the database uploads nothing');
  await cloud.quiet(() => api.settings.put({ weekly_goal: '4' }));
  await cloud.check();
  ok(!cloud.cloudState().dirty && srv.puts === 0, 'background writes inside quiet() upload nothing');

  console.log('3. Your change is pushed');
  await add('Sync Test A');
  ok(cloud.cloudState().dirty, 'a change marks the data as waiting');
  await cloud.check();
  ok(srv.row?.version === 1 && !cloud.cloudState().dirty && cloud._local().base === 1, 'first copy saved as version 1');
  await flush(); const copyA = exportBytes().slice();
  await add('Sync Test B'); await cloud.check();
  ok(srv.row?.version === 2 && cloud._local().base === 2, 'next change saved as version 2');
  await flush(); const copyAB = exportBytes().slice();
  await cloud.check();
  ok(srv.puts === 2, 'nothing is uploaded when nothing changed');

  console.log('4. A newer copy from the other device is pulled');
  await srv.otherDeviceSaves(copyA, 'Mac');
  const rev = cloud.cloudState().rev;
  await cloud.check();
  const n4 = await names();
  ok(n4.includes('Sync Test A') && !n4.includes('Sync Test B'), 'this device now shows the other device\'s data');
  ok(cloud._local().base === 3 && !cloud.cloudState().dirty && cloud.cloudState().rev === rev + 1, 'marked in step, screens told to reload');
  ok(srv.puts === 2, 'applying their copy did not bounce it back as a change');

  console.log('5. Both changed: nothing is overwritten');
  await add('Only On This Device');
  await srv.otherDeviceSaves(copyAB, 'Mac');
  await cloud.check();
  ok(cloud.cloudState().status === 'conflict' && cloud.cloudState().conflict?.device === 'Mac', 'conflict is raised, naming the other device');
  ok((await names()).includes('Only On This Device'), 'this device keeps its data');
  ok(srv.row.version === 4 && same(await cloud.unpack(srv.row.data, srv.row.enc), copyAB), 'the server copy is untouched');
  await add('Still Local'); await cloud.check();
  ok(cloud.cloudState().status === 'conflict' && srv.row.version === 4, 'further changes and checks do not push past a conflict');

  console.log('6. Resolve: use the other device\'s');
  await cloud.resolve('theirs');
  const n6 = await names();
  ok(n6.includes('Sync Test B') && !n6.includes('Only On This Device'), 'their data is now here');
  const st6 = await cloud.getStash();
  ok(!!st6 && st6.bytes.length > 1000, 'the copy that was not kept is set aside');
  ok(cloud.cloudState().status === 'idle' && !cloud.cloudState().dirty && cloud._local().base === 4, 'back in step');

  console.log('7. Resolve: keep this device\'s');
  await add('Keep Mine'); await srv.otherDeviceSaves(copyA, 'iPhone'); await cloud.check();
  ok(cloud.cloudState().status === 'conflict', 'conflict raised again');
  await cloud.resolve('mine'); await flush();
  ok(srv.row.version === 6 && same(await cloud.unpack(srv.row.data, srv.row.enc), exportBytes()), 'server now holds this device\'s data');
  const st7 = await cloud.getStash();
  ok(!!st7 && st7.from === 'iPhone' && same(st7.bytes, copyA), 'the other device\'s copy is set aside intact');
  ok((await names()).includes('Keep Mine') && cloud._local().base === 6 && !cloud.cloudState().dirty, 'this device unchanged and in step');

  console.log('8. Race: the other device saves between our check and our upload');
  await add('Racer'); srv.raceNextPut(); await cloud.check();
  ok(cloud.cloudState().status === 'conflict' && (await names()).includes('Racer'), 'upload is refused, conflict raised, local data kept');
  await cloud.resolve('mine');
  ok(cloud.cloudState().status === 'idle', 'resolved');

  console.log('9. Offline and signed out');
  await add('Offline Change'); srv.setOnline(false); await cloud.check();
  ok(cloud.cloudState().status === 'error' && cloud.cloudState().dirty, 'offline: change stays waiting, error shown');
  srv.setOnline(true); await cloud.check();
  ok(cloud.cloudState().status === 'idle' && !cloud.cloudState().dirty, 'back online: sent');
  srv.setSignedIn(false); const v9 = srv.row.version; await add('Signed Out Change'); await cloud.check();
  ok(cloud.cloudState().status === 'off' && cloud.cloudState().dirty && srv.row.version === v9, 'signed out: nothing sent, change kept for later');
  srv.setSignedIn(true); await cloud.check();
  ok(!cloud.cloudState().dirty && srv.row.version === v9 + 1, 'signed in again: sent');

  console.log('10. Progress photos');
  const img = new Blob([new Uint8Array([255, 216, 255, 1, 2, 3, 4, 5])], { type: 'image/jpeg' });
  await store.put('ph1', img); await cloud.flushPhotos();
  ok(srv.photos.has('ph1') && srv.photos.get('ph1').bytes === 8, 'a new photo is uploaded once');
  await store.clear();
  const back = await store.get('ph1');
  ok(!!back && back.size === 8 && back.type === 'image/jpeg', 'a device without the image downloads it when shown');
  srv.setOnline(false); await store.clear();
  ok((await store.get('ph1')) === null, 'offline and not on this device: reported missing, not invented');
  srv.setOnline(true);
  await store.remove('ph1'); await cloud.flushPhotos();
  ok(!srv.photos.has('ph1'), 'deleting a photo deletes the server copy');

  console.log('11. Before the database opens');
  cloud._reset(); cloud.setRemote(srv.remote);
  const fresh = new MemoryStorage(); await cloud.prepare(fresh);
  ok(!!fresh.bytes && same(fresh.bytes!, await cloud.unpack(srv.row.data, srv.row.enc)) && cloud._local().base === srv.row.version, 'a new device starts from the saved copy');
  cloud._reset(); cloud.setRemote(srv.remote); srv.setOnline(false);
  const off = new MemoryStorage(); await cloud.prepare(off, 300);
  ok(off.bytes === null, 'offline at start-up: opens what is on the device, no error');
  srv.setOnline(true);

  console.log('12. Calendar link helpers');
  ok(stableId('strong:12:2027-01-04T06:10:00') === stableId('strong:12:2027-01-04T06:10:00') && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/.test(stableId('x')), 'ids are stable and well formed');
  const ids = new Set(Array.from({ length: 5000 }, (_, i) => stableId(`strong:${i}:2027-01-04T06:10:00`)));
  ok(ids.size === 5000, 'no id collisions across 5,000 workouts');
  ok(garminType('running') === 'run' && garminType('lap_swimming') === 'swim' && garminType('strength_training') === 'strength' && garminType('cycling') === 'ride' && garminType('walking') === 'walk', 'Garmin activity types map correctly');
  ok(sessionMinutes(21 * 60) === 21 && sessionMinutes(147 * 60) === 147 && sessionMinutes(20) === 1 && sessionMinutes(6 * 3600) === 360, 'a normal session keeps its real length');
  ok(sessionMinutes(48 * 3600 + 21 * 60) === null && sessionMinutes(6 * 3600 + 1) === null && sessionMinutes(0) === null, 'a timer left running for hours (or with no end) gives no duration instead of a two-day block');

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
