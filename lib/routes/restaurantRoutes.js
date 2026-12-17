const restaurant = require('../restaurant');
const { generateSalePdf } = require('../pdf');

async function handleRestaurantRoutes(
  req,
  res,
  urlObj,
  { currentUser, sseHub, readJsonBody, sendJson, sendError, sendRouteError }
) {
  const method = req.method;
  const pathname = urlObj.pathname;

  if (!pathname.startsWith('/api/restaurant') && !pathname.startsWith('/api/kds')) {
    const kdsWaiterDeliverMatch = pathname.match(/^\/api\/kds\/orders\/([^/]+)\/waiter-deliver$/);
  if (method === 'POST' && kdsWaiterDeliverMatch) {
    const orderId = decodeURIComponent(kdsWaiterDeliverMatch[1]);
    try {
      const updated = await restaurant.confirmKitchenOrderWaiterDelivery(orderId, currentUser);
      if (!updated) {
        sendError(res, 404, 'Comanda no encontrada.');
        return true;
      }
      sseHub?.broadcast('kds:changed', { action: 'waiter-delivered', id: updated.id });
      if (updated.accountId) {
        sseHub?.broadcast('tables:changed', { action: 'kds-status-updated', id: updated.accountId });
      }
      sendJson(res, 200, updated);
    } catch (err) {
      sendRouteError(res, err, 409);
    }
    return true;
  }

  return false;
  }

  // Mapa general de áreas y mesas
  if (method === 'GET' && pathname === '/api/restaurant/overview') {
    sendJson(res, 200, await restaurant.getRestaurantOverview());
    return true;
  }

  // Áreas / Salones
  if (method === 'POST' && pathname === '/api/restaurant/areas') {
    const body = await readJsonBody(req);
    try {
      const created = await restaurant.createArea(body);
      sseHub?.broadcast('tables:changed', { action: 'area-created', id: created.id });
      sendJson(res, 201, created);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const areaMatch = pathname.match(/^\/api\/restaurant\/areas\/([^/]+)$/);
  if (areaMatch) {
    const id = decodeURIComponent(areaMatch[1]);
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      try {
        const updated = await restaurant.updateArea(id, body);
        if (!updated) {
          sendError(res, 404, 'Área no encontrada.');
          return true;
        }
        sseHub?.broadcast('tables:changed', { action: 'area-updated', id: updated.id });
        sendJson(res, 200, updated);
      } catch (err) {
        sendRouteError(res, err, 400);
      }
      return true;
    }
    if (method === 'DELETE') {
      try {
        const removed = await restaurant.deleteArea(id);
        if (!removed) {
          sendError(res, 404, 'Área no encontrada.');
          return true;
        }
        sseHub?.broadcast('tables:changed', { action: 'area-deleted', id: removed.id });
        sendJson(res, 200, { ok: true, removed });
      } catch (err) {
        sendRouteError(res, err, 409);
      }
      return true;
    }
  }

  // Mesas
  if (method === 'POST' && pathname === '/api/restaurant/tables') {
    const body = await readJsonBody(req);
    try {
      const created = await restaurant.createTable(body);
      sseHub?.broadcast('tables:changed', { action: 'table-created', id: created.id });
      sendJson(res, 201, created);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const tableMatch = pathname.match(/^\/api\/restaurant\/tables\/([^/]+)$/);
  if (tableMatch) {
    const id = decodeURIComponent(tableMatch[1]);
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      try {
        const updated = await restaurant.updateTable(id, body);
        if (!updated) {
          sendError(res, 404, 'Mesa no encontrada.');
          return true;
        }
        sseHub?.broadcast('tables:changed', { action: 'table-updated', id: updated.id });
        sendJson(res, 200, updated);
      } catch (err) {
        sendRouteError(res, err, 400);
      }
      return true;
    }
    if (method === 'DELETE') {
      try {
        const removed = await restaurant.deleteTable(id);
        if (!removed) {
          sendError(res, 404, 'Mesa no encontrada.');
          return true;
        }
        sseHub?.broadcast('tables:changed', { action: 'table-deleted', id: removed.id });
        sendJson(res, 200, { ok: true, removed });
      } catch (err) {
        sendRouteError(res, err, 409);
      }
      return true;
    }
  }

  const openTableMatch = pathname.match(/^\/api\/restaurant\/tables\/([^/]+)\/open$/);
  if (method === 'POST' && openTableMatch) {
    const tableId = decodeURIComponent(openTableMatch[1]);
    const body = await readJsonBody(req);
    try {
      const account = await restaurant.openTableAccount(tableId, body, currentUser);
      sseHub?.broadcast('tables:changed', { action: 'account-opened', id: account.id });
      sendJson(res, 201, account);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  // Cuentas de mesa
  const accountMatch = pathname.match(/^\/api\/restaurant\/accounts\/([^/]+)$/);
  if (accountMatch && method === 'GET') {
    const accountId = decodeURIComponent(accountMatch[1]);
    const account = await restaurant.getAccountDetails(accountId);
    if (!account) {
      sendError(res, 404, 'Cuenta de mesa no encontrada.');
      return true;
    }
    sendJson(res, 200, account);
    return true;
  }

  const addItemMatch = pathname.match(/^\/api\/restaurant\/accounts\/([^/]+)\/items$/);
  if (method === 'POST' && addItemMatch) {
    const accountId = decodeURIComponent(addItemMatch[1]);
    const body = await readJsonBody(req);
    try {
      const account = await restaurant.addItemToAccount(accountId, body, currentUser);
      sseHub?.broadcast('tables:changed', { action: 'item-added', id: account.id });
      sendJson(res, 201, account);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const itemMatch = pathname.match(/^\/api\/restaurant\/accounts\/([^/]+)\/items\/([^/]+)$/);
  if (itemMatch) {
    const accountId = decodeURIComponent(itemMatch[1]);
    const itemId = decodeURIComponent(itemMatch[2]);
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      try {
        const account = await restaurant.updateAccountItem(accountId, itemId, body, currentUser);
        sseHub?.broadcast('tables:changed', { action: 'item-updated', id: account.id });
        sendJson(res, 200, account);
      } catch (err) {
        sendRouteError(res, err, 400);
      }
      return true;
    }
    if (method === 'DELETE') {
      const body = await readJsonBody(req).catch(() => ({}));
      try {
        const account = await restaurant.removeAccountItem(accountId, itemId, body, currentUser);
        sseHub?.broadcast('tables:changed', { action: 'item-removed', id: account.id });
        sseHub?.broadcast('inventory:changed', { action: 'item-reverted' });
        sseHub?.broadcast('elaboration:changed', { action: 'item-reverted' });
        sseHub?.broadcast('products:changed', { action: 'stock-updated' });
        sendJson(res, 200, account);
      } catch (err) {
        sendRouteError(res, err, 400);
      }
      return true;
    }
  }

  const deliverItemMatch = pathname.match(
    /^\/api\/restaurant\/accounts\/([^/]+)\/items\/([^/]+)\/deliver$/
  );
  if (method === 'POST' && deliverItemMatch) {
    const accountId = decodeURIComponent(deliverItemMatch[1]);
    const itemId = decodeURIComponent(deliverItemMatch[2]);
    try {
      const account = await restaurant.markAccountItemDelivered(accountId, itemId, currentUser);
      sseHub?.broadcast('tables:changed', { action: 'item-delivered', id: account.id });
      sseHub?.broadcast('inventory:changed', { action: 'item-delivered' });
      sseHub?.broadcast('elaboration:changed', { action: 'item-delivered' });
      sseHub?.broadcast('products:changed', { action: 'stock-updated' });
      sendJson(res, 200, account);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const sendKitchenMatch = pathname.match(/^\/api\/restaurant\/accounts\/([^/]+)\/send-kitchen$/);
  if (method === 'POST' && sendKitchenMatch) {
    const accountId = decodeURIComponent(sendKitchenMatch[1]);
    const body = await readJsonBody(req);
    try {
      const result = await restaurant.sendAccountToKitchen(accountId, body, currentUser);
      const orderIds = Array.isArray(result.kitchenOrders)
        ? result.kitchenOrders.map((o) => o.id)
        : result.kitchenOrder
          ? [result.kitchenOrder.id]
          : [];
      sseHub?.broadcast('kds:changed', {
        action: 'order-created',
        id: result.kitchenOrder?.id || orderIds[0] || null,
        ids: orderIds
      });
      sseHub?.broadcast('tables:changed', { action: 'sent-to-kitchen', id: accountId });
      sseHub?.broadcast('inventory:changed', { action: 'kitchen-consumed' });
      sseHub?.broadcast('elaboration:changed', { action: 'kitchen-consumed' });
      sseHub?.broadcast('products:changed', { action: 'stock-updated' });
      sendJson(res, 201, result);
    } catch (err) {
      sendRouteError(res, err, 409);
    }
    return true;
  }

  const reqBillMatch = pathname.match(/^\/api\/restaurant\/accounts\/([^/]+)\/request-bill$/);
  if (method === 'POST' && reqBillMatch) {
    const accountId = decodeURIComponent(reqBillMatch[1]);
    try {
      const account = await restaurant.requestAccountBill(accountId, currentUser);
      sseHub?.broadcast('tables:changed', { action: 'bill-requested', id: account.id });
      sendJson(res, 200, account);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const reopenMatch = pathname.match(/^\/api\/restaurant\/accounts\/([^/]+)\/reopen$/);
  if (method === 'POST' && reopenMatch) {
    const accountId = decodeURIComponent(reopenMatch[1]);
    try {
      const account = await restaurant.reopenTableAccount(accountId, currentUser);
      sseHub?.broadcast('tables:changed', { action: 'account-reopened', id: account.id });
      sendJson(res, 200, account);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const transferMatch = pathname.match(/^\/api\/restaurant\/accounts\/([^/]+)\/transfer$/);
  if (method === 'POST' && transferMatch) {
    const accountId = decodeURIComponent(transferMatch[1]);
    const body = await readJsonBody(req);
    try {
      const account = await restaurant.transferAccount(accountId, body, currentUser);
      sseHub?.broadcast('tables:changed', { action: 'account-transferred', id: account.id });
      sseHub?.broadcast('kds:changed', { action: 'table-transferred', id: account.id });
      sendJson(res, 200, account);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const splitMatch = pathname.match(/^\/api\/restaurant\/accounts\/([^/]+)\/split$/);
  if (method === 'POST' && splitMatch) {
    const accountId = decodeURIComponent(splitMatch[1]);
    const body = await readJsonBody(req);
    try {
      const result = await restaurant.splitAccount(accountId, body, currentUser);
      sseHub?.broadcast('tables:changed', { action: 'account-split', id: accountId });
      sendJson(res, 201, result);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const checkoutMatch = pathname.match(/^\/api\/restaurant\/accounts\/([^/]+)\/checkout$/);
  if (method === 'POST' && checkoutMatch) {
    const accountId = decodeURIComponent(checkoutMatch[1]);
    const body = await readJsonBody(req);
    try {
      const result = await restaurant.checkoutTableAccount(
        accountId,
        body,
        currentUser,
        generateSalePdf
      );
      const cobradoPor =
        `${currentUser?.nombre || ''} ${currentUser?.apellido || ''}`.trim() ||
        currentUser?.usuario ||
        'Cajera';
      sseHub?.broadcast('tables:changed', {
        action: 'account-checked-out',
        id: accountId,
        mesaNombre: result.account?.mesaNombre || result.sale?.mesaNombre || '',
        areaNombre: result.account?.areaNombre || result.sale?.areaNombre || '',
        numeroCuenta: result.account?.numeroCuenta || '',
        etiqueta: result.account?.etiqueta || '',
        numeroTicket: result.sale?.numeroTicket || '',
        total: result.sale?.total ?? result.account?.total ?? 0,
        cobradoPor
      });
      sseHub?.broadcast('sales:changed', { action: 'created', id: result.sale?.id });
      sseHub?.broadcast('shift:changed', { action: 'sale' });
      sseHub?.broadcast('inventory:changed', { action: 'sale', id: result.sale?.id });
      sseHub?.broadcast('elaboration:changed', { action: 'sale', id: result.sale?.id });
      sseHub?.broadcast('products:changed', { action: 'stock-updated' });
      sendJson(res, 201, result);
    } catch (err) {
      sendRouteError(res, err, 409);
    }
    return true;
  }

  const cancelAccMatch = pathname.match(/^\/api\/restaurant\/accounts\/([^/]+)\/cancel$/);
  if (method === 'POST' && cancelAccMatch) {
    const accountId = decodeURIComponent(cancelAccMatch[1]);
    try {
      const account = await restaurant.cancelEmptyAccount(accountId, currentUser);
      sseHub?.broadcast('tables:changed', { action: 'account-cancelled', id: account.id });
      sendJson(res, 200, account);
    } catch (err) {
      sendRouteError(res, err, 409);
    }
    return true;
  }

  // Pantalla de Cocina y Bar (KDS)
  if (method === 'GET' && pathname === '/api/kds/orders') {
    const includeDelivered = urlObj.searchParams.get('includeDelivered') !== '0';
    const station = urlObj.searchParams.get('station') || null;
    const orders = await restaurant.getKitchenOrders({ includeDelivered, station });
    sendJson(res, 200, orders);
    return true;
  }

  const kdsStatusMatch = pathname.match(/^\/api\/kds\/orders\/([^/]+)\/status$/);
  if (method === 'PATCH' && kdsStatusMatch) {
    const orderId = decodeURIComponent(kdsStatusMatch[1]);
    const body = await readJsonBody(req);
    try {
      const updated = await restaurant.updateKitchenOrderStatus(orderId, body?.estado, currentUser);
      if (!updated) {
        sendError(res, 404, 'Comanda no encontrada.');
        return true;
      }
      sseHub?.broadcast('kds:changed', { action: 'status-updated', id: updated.id });
      sseHub?.broadcast('tables:changed', { action: 'kds-status-updated', id: updated.accountId });
      sendJson(res, 200, updated);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const kdsItemStatusMatch = pathname.match(/^\/api\/kds\/order-items\/([^/]+)\/status$/);
  if (method === 'PATCH' && kdsItemStatusMatch) {
    const itemId = decodeURIComponent(kdsItemStatusMatch[1]);
    const body = await readJsonBody(req);
    try {
      const updated = await restaurant.updateKitchenOrderItemStatus(
        itemId,
        body?.estado,
        currentUser
      );
      if (!updated) {
        sendError(res, 404, 'Ítem de comanda no encontrado.');
        return true;
      }
      sseHub?.broadcast('kds:changed', { action: 'item-status-updated', id: updated.id });
      sseHub?.broadcast('tables:changed', { action: 'kds-status-updated', id: updated.accountId });
      sendJson(res, 200, updated);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const kdsWaiterDeliverMatch = pathname.match(/^\/api\/kds\/orders\/([^/]+)\/waiter-deliver$/);
  if (method === 'POST' && kdsWaiterDeliverMatch) {
    const orderId = decodeURIComponent(kdsWaiterDeliverMatch[1]);
    try {
      const updated = await restaurant.confirmKitchenOrderWaiterDelivery(orderId, currentUser);
      if (!updated) {
        sendError(res, 404, 'Comanda no encontrada.');
        return true;
      }
      sseHub?.broadcast('kds:changed', { action: 'waiter-delivered', id: updated.id });
      if (updated.accountId) {
        sseHub?.broadcast('tables:changed', { action: 'kds-status-updated', id: updated.accountId });
      }
      sendJson(res, 200, updated);
    } catch (err) {
      sendRouteError(res, err, 409);
    }
    return true;
  }

  return false;
}

module.exports = {
  handleRestaurantRoutes
};
