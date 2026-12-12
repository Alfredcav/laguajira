const test = require('node:test');
const assert = require('node:assert/strict');
const {
  CASH_DENOMINATIONS,
  parseCashBreakdown,
  validateShiftEndCash
} = require('../lib/storage');

test('CASH_DENOMINATIONS contiene las 14 denominaciones solicitadas en orden descendente', () => {
  assert.deepEqual(
    [...CASH_DENOMINATIONS],
    [20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 3, 1]
  );
});

test('parseCashBreakdown calcula correctamente el total y subtotales para todas las denominaciones', () => {
  const input = {
    20000: 1,
    10000: 2,
    5000: 1,
    2000: 1,
    1000: 1,
    500: 1,
    200: 1,
    100: 1,
    50: 1,
    20: 1,
    10: 1,
    5: 1,
    3: 2,
    1: 4
  };
  const parsed = parseCashBreakdown(input);
  // 20000 + 20000 + 5000 + 2000 + 1000 + 500 + 200 + 100 + 50 + 20 + 10 + 5 + 6 + 4 = 48895
  assert.equal(parsed.total, 48895);
  assert.equal(parsed.totalBilletes, 19);
  assert.equal(parsed.billetes.length, 14);
  assert.deepEqual(parsed.billetes[0], { denominacion: 20000, cantidad: 1, subtotal: 20000 });
  assert.deepEqual(parsed.billetes[12], { denominacion: 3, cantidad: 2, subtotal: 6 });
  assert.deepEqual(parsed.billetes[13], { denominacion: 1, cantidad: 4, subtotal: 4 });
});

test('parseCashBreakdown acepta entradas parciales, cadenas vacías y formato de arreglo', () => {
  const fromObject = parseCashBreakdown({ 1000: '2', 500: '', 3: '1' });
  assert.equal(fromObject.total, 2003);
  assert.equal(fromObject.totalBilletes, 3);
  assert.equal(fromObject.cantidades['20000'], 0);
  assert.equal(fromObject.cantidades['1000'], 2);
  assert.equal(fromObject.cantidades['3'], 1);

  const fromArray = parseCashBreakdown([
    { denominacion: 5000, cantidad: 1 },
    { denominacion: 20, cantidad: 3 }
  ]);
  assert.equal(fromArray.total, 5060);
  assert.equal(fromArray.totalBilletes, 4);
});

test('parseCashBreakdown rechaza denominaciones inválidas, cantidades negativas o decimales', () => {
  assert.throws(() => parseCashBreakdown({ 25: 1 }), /Denominación de billete no permitida/);
  assert.throws(() => parseCashBreakdown({ 100: -1 }), /número entero mayor o igual a 0/);
  assert.throws(() => parseCashBreakdown({ 100: '1.5' }), /número entero mayor o igual a 0/);
  assert.throws(
    () => parseCashBreakdown([{ denominacion: 100, cantidad: 1 }, { denominacion: 100, cantidad: 2 }]),
    /duplicada/
  );
});

test('validateShiftEndCash valida desglose de billetes contra total vendido del turno', () => {
  const activeShift = { totalVendido: 1553 };
  const cashier = { rol: 'Cajera' };
  const admin = { rol: 'Administrador' };
  const config = { currencySymbol: 'CUP', currencyPosition: 'after' };

  const ok = validateShiftEndCash(activeShift, cashier, config, {
    desgloseBilletes: { 1000: 1, 500: 1, 50: 1, 3: 1 }
  });
  assert.equal(ok.dineroCierre, 1553);
  assert.equal(ok.desgloseBilletes.total, 1553);
  assert.equal(ok.desgloseBilletes.totalBilletes, 4);

  // Rechaza cuando el desglose no coincide con las ventas
  assert.throws(
    () =>
      validateShiftEndCash(activeShift, cashier, config, {
        desgloseBilletes: { 1000: 1, 500: 1 }
      }),
    /No puedes finalizar el turno/
  );

  // Rechaza cuando dineroActual enviado no coincide con el desglose
  assert.throws(
    () =>
      validateShiftEndCash(activeShift, cashier, config, {
        dineroActual: 1553,
        desgloseBilletes: { 1000: 1, 500: 1 }
      }),
    /no coincide con el total calculado del desglose/
  );

  // Administrador puede cerrar sin desglose ni dineroActual
  const adminClose = validateShiftEndCash(activeShift, admin, config, {});
  assert.equal(adminClose.dineroCierre, null);
  assert.equal(adminClose.desgloseBilletes, null);
});
