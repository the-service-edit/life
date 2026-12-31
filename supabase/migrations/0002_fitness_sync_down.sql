-- Removes the Fitness sync tables. Your training data on each device is not touched; only the server copies go.
drop table if exists public.life_fitness_photos;
drop table if exists public.life_fitness_db;
