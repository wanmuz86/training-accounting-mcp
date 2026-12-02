-- seed.sql : baseline metadata only. Reference data is loaded from data/*.csv by `npm run db:import`.
insert into training.training_metadata (id, dataset_version, training_environment, schema_version)
values (true, 'v1', 'classroom', '1')
on conflict (id) do nothing;
