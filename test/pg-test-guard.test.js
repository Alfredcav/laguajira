const test = require('node:test');
const assert = require('node:assert/strict');

const {
  prepareIsolatedPgTestEnv,
  assertIsolatedPgTestEnv
} = require('./pg-test-guard');

test('pg-test-guard acepta únicamente 127.0.0.1 o localhost, guajira_tpv_test y usuario postgres o guajira_test', () => {
  const resLocalIp = assertIsolatedPgTestEnv({
    NODE_ENV: 'test',
    PGHOST: '127.0.0.1',
    PGPORT: '5432',
    PGDATABASE: 'guajira_tpv_test',
    PGUSER: 'guajira_test',
    PGPASSWORD: 'clave_solo_unit_test'
  });
  assert.deepEqual(resLocalIp, {
    source: 'PG*',
    host: '127.0.0.1',
    port: 5432,
    database: 'guajira_tpv_test',
    user: 'guajira_test'
  });

  const resPostgresUser = assertIsolatedPgTestEnv({
    PGHOST: 'localhost',
    PGDATABASE: 'guajira_tpv_test',
    PGUSER: 'postgres',
    PGPASSWORD: 'clave_solo_unit_test'
  });
  assert.equal(resPostgresUser.host, 'localhost');
  assert.equal(resPostgresUser.database, 'guajira_tpv_test');
  assert.equal(resPostgresUser.user, 'postgres');

  const resUrl = assertIsolatedPgTestEnv({
    DATABASE_URL: 'postgresql://postgres:clave_solo_unit_test@127.0.0.1:5432/guajira_tpv_test'
  });
  assert.deepEqual(resUrl, {
    source: 'DATABASE_URL',
    host: '127.0.0.1',
    port: 5432,
    database: 'guajira_tpv_test',
    user: 'postgres'
  });
});

test('pg-test-guard rechaza NODE_ENV=production incluso con destino local válido', () => {
  assert.throws(
    () =>
      assertIsolatedPgTestEnv({
        NODE_ENV: 'production',
        PGHOST: '127.0.0.1',
        PGDATABASE: 'guajira_tpv_test',
        PGUSER: 'guajira_test',
        PGPASSWORD: 'clave_solo_unit_test'
      }),
    /NODE_ENV=production/i
  );
});

test('pg-test-guard rechaza base de desarrollo guajira_tpv, usuarios no autorizados, hosts externos y falta de clave', () => {
  // Valores por defecto (guajira_tpv + postgres) -> sigue bloqueado porque la BD es guajira_tpv
  assert.throws(
    () =>
      assertIsolatedPgTestEnv({
        PGPASSWORD: 'clave_solo_unit_test'
      }),
    /guajira_tpv.*guajira_tpv_test/i
  );

  // Base real explícita con postgres o guajira_test
  assert.throws(
    () =>
      assertIsolatedPgTestEnv({
        PGHOST: '127.0.0.1',
        PGDATABASE: 'guajira_tpv',
        PGUSER: 'postgres',
        PGPASSWORD: 'clave_solo_unit_test'
      }),
    /guajira_tpv_test/i
  );

  // Usuario no autorizado
  assert.throws(
    () =>
      assertIsolatedPgTestEnv({
        PGHOST: '127.0.0.1',
        PGDATABASE: 'guajira_tpv_test',
        PGUSER: 'otro_usuario',
        PGPASSWORD: 'clave_solo_unit_test'
      }),
    /usuario .* no permitido/i
  );

  // Hosts externos (Render, Hostinger, LAN)
  for (const externalHost of [
    'dpg-abc123.oregon-postgres.render.com',
    'srv12345.hstgr.cloud',
    '192.168.1.50',
    '0.0.0.0'
  ]) {
    assert.throws(
      () =>
        assertIsolatedPgTestEnv({
          PGHOST: externalHost,
          PGDATABASE: 'guajira_tpv_test',
          PGUSER: 'postgres',
          PGPASSWORD: 'clave_solo_unit_test'
        }),
      /host .* no permitido/i
    );
  }

  // Sin contraseña
  assert.throws(
    () =>
      assertIsolatedPgTestEnv({
        PGHOST: '127.0.0.1',
        PGDATABASE: 'guajira_tpv_test',
        PGUSER: 'postgres'
      }),
    /falta contraseña/i
  );
});

test('pg-test-guard impide que DATABASE_URL eluda las restricciones aunque existan variables PG* válidas', () => {
  const validPgVars = {
    PGHOST: '127.0.0.1',
    PGDATABASE: 'guajira_tpv_test',
    PGUSER: 'guajira_test',
    PGPASSWORD: 'clave_solo_unit_test'
  };

  // DATABASE_URL hacia Render/externo prevalece y debe bloquearse
  assert.throws(
    () =>
      assertIsolatedPgTestEnv({
        ...validPgVars,
        DATABASE_URL: 'postgresql://guajira_test:secret@db.render.internal:5432/guajira_tpv_test'
      }),
    /host .* no permitido/i
  );

  // DATABASE_URL hacia guajira_tpv real
  assert.throws(
    () =>
      assertIsolatedPgTestEnv({
        ...validPgVars,
        DATABASE_URL: 'postgresql://guajira_test:secret@127.0.0.1:5432/guajira_tpv'
      }),
    /guajira_tpv_test/i
  );

  // DATABASE_URL con usuario no autorizado
  assert.throws(
    () =>
      assertIsolatedPgTestEnv({
        ...validPgVars,
        DATABASE_URL: 'postgresql://render_admin:secret@127.0.0.1:5432/guajira_tpv_test'
      }),
    /usuario .* no permitido/i
  );

  // DATABASE_URL con formato key=value de libpq
  assert.throws(
    () =>
      assertIsolatedPgTestEnv({
        ...validPgVars,
        DATABASE_URL: 'host=externo.hstgr.cloud dbname=guajira_tpv user=postgres password=x'
      }),
    /formato no permitido/i
  );

  // DATABASE_URL intentando sobrescribir destino vía query params (?host=, ?dbname=, ?user=)
  assert.throws(
    () =>
      assertIsolatedPgTestEnv({
        ...validPgVars,
        DATABASE_URL:
          'postgresql://guajira_test:secret@127.0.0.1:5432/guajira_tpv_test?host=remote.example.com'
      }),
    /parámetro de conexión no permitido/i
  );

  assert.throws(
    () =>
      assertIsolatedPgTestEnv({
        ...validPgVars,
        DATABASE_URL:
          'postgresql://guajira_test:secret@127.0.0.1:5432/guajira_tpv_test?dbname=guajira_tpv'
      }),
    /parámetro de conexión no permitido/i
  );
});

test('prepareIsolatedPgTestEnv desactiva autocarga de .env en lib/db.js', () => {
  const fakeEnv = {};
  prepareIsolatedPgTestEnv(fakeEnv);
  assert.equal(fakeEnv.TPV_DISABLE_DOTENV, '1');
});
