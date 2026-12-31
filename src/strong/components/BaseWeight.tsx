// Weight setup for an exercise, so the app shows the WHOLE weight you lift:
//   - is the number you type one side (plates per side) or everything you add?
//   - the empty bar, sled or machine it sits on.
// Whole weight = typed × (one side ? 2 : 1) + bar / machine.
// Used from the workout screen and the exercise page.
import React, { useEffect, useState } from 'react';
import { api, Exercise } from '../api';
import { Button, Sheet, Field, TextInput, Seg } from './ui';
import { cx, fmtWeight, getUnits, inKg, kgOut, baseWord, totalKg } from '../util';

type Past = 'same' | 'included' | 'keep';
type Info = { base_weight: number | null; per_side: number; legacy: number; stamped: number };

export function BaseWeightSheet({ open, onClose, exercise, onSaved }: {
  open: boolean; onClose: () => void;
  exercise: { id: number; name: string; equipment: string; base_weight: number | null; per_side: number };
  onSaved: (e: Exercise) => void;
}) {
  const configured = !!(exercise.base_weight || exercise.per_side);
  const [value, setValue] = useState('');
  const [side, setSide] = useState(false);
  const [info, setInfo] = useState<Info | null>(null);
  const [past, setPast] = useState<Past>('same');
  const [fixPast, setFixPast] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setValue(exercise.base_weight ? String(kgOut(exercise.base_weight)) : '');
    // barbells are loaded plate-by-plate per side, so that is the starting guess for a new setup
    setSide(configured ? !!exercise.per_side : exercise.equipment === 'barbell');
    setPast('same'); setFixPast(false); setErr(''); setInfo(null);
    api.exercises.weightSetupInfo(exercise.id).then(setInfo);
  }, [open, exercise.id, exercise.base_weight, exercise.per_side]);

  const word = baseWord(exercise.equipment);
  const num = value.trim() === '' ? 0 : Number(value.replace(',', '.'));
  const valid = Number.isFinite(num) && num >= 0;
  const kg = valid && num > 0 ? inKg(num) : null;
  const hasSetup = kg != null || side;
  const changed = (kg ?? 0) !== (exercise.base_weight ?? 0) || side !== !!exercise.per_side;
  // Sets logged before any setup existed: ask how they were typed.
  const askPast = hasSetup && !!info && info.legacy > 0;
  const canInclude = !side && kg != null;     // "already included the bar" only makes sense for a whole-load number
  const pastChoice: Past = past === 'included' && !canInclude ? 'same' : past === 'keep' && canInclude ? 'same' : past;
  // Changing a setup that is already on past sets: offer to correct those too.
  const askFix = !!info && info.stamped > 0 && changed;
  const chips = getUnits() === 'lb' ? [45, 35, 25, 15] : [20, 15, 10, 7.5];

  // worked example in the user's units
  const exTyped = getUnits() === 'lb' ? 45 : 20;
  const exWhole = totalKg({ weight: inKg(exTyped), base_weight: kg, per_side: side ? 1 : 0 });
  const formula = `${side ? '2 × ' : ''}${exTyped}${kg != null ? ` + ${fmtWeight(kg)} ${word}` : ''}`;

  async function save(setup: { base_kg: number | null; per_side: boolean }, clearing = false) {
    try {
      onSaved(await api.exercises.setWeightSetup(exercise.id, setup, !clearing && askPast ? pastChoice : 'keep', !clearing && askFix && fixPast));
    } catch (e: any) { setErr(e?.message || 'Could not save'); }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Weight setup">
      <p className="text-[13px] text-mut mb-4">Tell the app how you load {exercise.name}, and it shows the whole weight you lift.</p>

      <div className="mb-4">
        <div className="text-[13px] text-mut mb-1.5 font-medium">The number I type is</div>
        <Seg value={side ? 'side' : 'all'} onChange={(v) => setSide(v === 'side')}
          options={[{ value: 'side', label: 'One side' }, { value: 'all', label: 'Everything I add' }]} />
      </div>

      <Field label={`${word === 'bar' ? 'Bar' : word === 'machine' ? 'Machine' : 'Bar / machine'} weight (${getUnits()})`}>
        <TextInput inputMode="decimal" value={value} placeholder="0" onChange={(e) => { setValue(e.target.value); setErr(''); }} />
      </Field>
      {exercise.equipment !== 'machine' && exercise.equipment !== 'cable' && (
        <div className="flex gap-2 -mt-2 mb-4">
          {chips.map((c) => (
            <button key={c} onClick={() => setValue(String(c))}
              className={cx('flex-1 py-2 rounded-xl text-[13px] font-medium border', Number(value) === c ? 'bg-accent text-white border-accent' : 'bg-surface2 text-mut border-edge')}>
              {c} {getUnits()}
            </button>
          ))}
        </div>
      )}

      {hasSetup && valid && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-surface2 border border-edge text-[13px] text-mut">
          Type <span className="text-ink font-semibold">{exTyped}</span> and it counts as <span className="text-ink font-semibold">{fmtWeight(exWhole)}</span>
          <span className="text-dim"> ({formula})</span>
        </div>
      )}

      {askPast && (
        <div className="mb-4">
          <div className="text-[13px] text-mut mb-1.5 font-medium">The sets you have already logged for this</div>
          <div className="space-y-2">
            <Choice on={pastChoice === 'same'} onClick={() => setPast('same')} title="Were typed the same way"
              sub="Past sets are counted the same way, so old and new totals line up." />
            {canInclude ? (
              <Choice on={pastChoice === 'included'} onClick={() => setPast('included')} title={`Already included the ${word}`}
                sub="Past totals stay the same. From now on you only type what you add." />
            ) : (
              <Choice on={pastChoice === 'keep'} onClick={() => setPast('keep')} title="Were typed as the whole weight"
                sub="Past sets stay exactly as they are." />
            )}
          </div>
        </div>
      )}
      {askFix && (
        <button onClick={() => setFixPast(!fixPast)} className="flex items-start gap-2.5 text-left mb-4 w-full">
          <span className={cx('mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center text-[12px] font-bold shrink-0', fixPast ? 'bg-accent border-accent text-white' : 'border-edge text-transparent')}>✓</span>
          <span className="text-[13px] text-mut">Also correct past workouts. Leave this off if the equipment itself changed.</span>
        </button>
      )}

      {err && <div className="text-bad text-[13px] mb-3">{err}</div>}
      <Button className="w-full" disabled={!valid} onClick={() => save({ base_kg: kg, per_side: side })}>Save</Button>
      {configured ? (
        <button onClick={() => save({ base_kg: null, per_side: false }, true)} className="w-full mt-3 text-bad text-[14px] font-medium py-2 active:opacity-60">Clear weight setup</button>
      ) : null}
    </Sheet>
  );
}

function Choice({ on, onClick, title, sub }: { on: boolean; onClick: () => void; title: string; sub: string }) {
  return (
    <button onClick={onClick}
      className={cx('w-full text-left px-4 py-3 rounded-xl border', on ? 'border-accent bg-accent/10' : 'border-edge bg-surface2')}>
      <div className={cx('text-[14px] font-semibold', on ? 'text-ink' : 'text-mut')}>{title}</div>
      <div className="text-[12px] text-mut mt-0.5">{sub}</div>
    </button>
  );
}
