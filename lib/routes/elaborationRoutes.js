const elaboration = require('../elaboration');
const storage = require('../storage');
const { generateElaborationMovementsPdfBuffer } = require('../pdf');

async function handleElaborationRoutes(
  req,
  res,
  urlObj,
  { currentUser, sseHub, readJsonBody, sendJson, sendError, sendRouteError }
) {
  const method = req.method;
  const pathname = urlObj.pathname;

  if (!pathname.startsWith('/api/elaboration')) {
    return false;
  }

  // Categorías independientes de Elaboración (Cat. Elaboración)
  if (method === 'GET' && pathname === '/api/elaboration/categories') {
    const list = await elaboration.getElaborationCategories();
    sendJson(res, 200, list);
    return true;
  }

  if (method === 'POST' && pathname === '/api/elaboration/categories') {
    const body = await readJsonBody(req);
    try {
      const created = await elaboration.createElaborationCategory(body);
      sseHub?.broadcast('elaboration:changed', { action: 'category-created', id: created.id });
      sendJson(res, 201, created);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const catMatch = pathname.match(/^\/api\/elaboration\/categories\/([^/]+)$/);
  if (catMatch) {
    const id = decodeURIComponent(catMatch[1]);
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      try {
        const updated = await elaboration.updateElaborationCategory(id, body);
        if (!updated) {
          sendError(res, 404, 'Categoría de elaboración no encontrada.');
          return true;
        }
        sseHub?.broadcast('elaboration:changed', { action: 'category-updated', id: updated.id });
        sendJson(res, 200, updated);
      } catch (err) {
        sendRouteError(res, err, 400);
      }
      return true;
    }
    if (method === 'DELETE') {
      try {
        const removed = await elaboration.deleteElaborationCategory(id);
        if (!removed) {
          sendError(res, 404, 'Categoría de elaboración no encontrada.');
          return true;
        }
        sseHub?.broadcast('elaboration:changed', { action: 'category-deleted', id: removed.id });
        sendJson(res, 200, { ok: true, removed });
      } catch (err) {
        sendRouteError(res, err, 409);
      }
      return true;
    }
  }

  // Categorías independientes de Recetas (Cat. Recetas)
  if (method === 'GET' && pathname === '/api/elaboration/recipe-categories') {
    const list = await elaboration.getRecipeCategories();
    sendJson(res, 200, list);
    return true;
  }

  if (method === 'POST' && pathname === '/api/elaboration/recipe-categories') {
    const body = await readJsonBody(req);
    try {
      const created = await elaboration.createRecipeCategory(body);
      sseHub?.broadcast('elaboration:changed', { action: 'recipe-category-created', id: created.id });
      sendJson(res, 201, created);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const recipeCatMatch = pathname.match(/^\/api\/elaboration\/recipe-categories\/([^/]+)$/);
  if (recipeCatMatch) {
    const id = decodeURIComponent(recipeCatMatch[1]);
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      try {
        const updated = await elaboration.updateRecipeCategory(id, body);
        if (!updated) {
          sendError(res, 404, 'Categoría de recetas no encontrada.');
          return true;
        }
        sseHub?.broadcast('elaboration:changed', { action: 'recipe-category-updated', id: updated.id });
        sendJson(res, 200, updated);
      } catch (err) {
        sendRouteError(res, err, 400);
      }
      return true;
    }
    if (method === 'DELETE') {
      try {
        const removed = await elaboration.deleteRecipeCategory(id);
        if (!removed) {
          sendError(res, 404, 'Categoría de recetas no encontrada.');
          return true;
        }
        sseHub?.broadcast('elaboration:changed', { action: 'recipe-category-deleted', id: removed.id });
        sendJson(res, 200, { ok: true, removed });
      } catch (err) {
        sendRouteError(res, err, 409);
      }
      return true;
    }
  }

  // Inventario independiente de Elaboración (insumos / materias primas)
  if (method === 'GET' && pathname === '/api/elaboration/ingredients') {
    const onlyActive = urlObj.searchParams.get('active') === '1';
    const list = await elaboration.getElaborationIngredients({ onlyActive });
    sendJson(res, 200, list);
    return true;
  }

  if (method === 'POST' && pathname === '/api/elaboration/ingredients') {
    const body = await readJsonBody(req);
    try {
      const created = await elaboration.createElaborationIngredient(body, currentUser);
      sseHub?.broadcast('elaboration:changed', { action: 'ingredient-created', id: created.id });
      sendJson(res, 201, created);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const ingAdjustMatch = pathname.match(/^\/api\/elaboration\/ingredients\/([^/]+)\/adjust$/);
  if (method === 'POST' && ingAdjustMatch) {
    const id = decodeURIComponent(ingAdjustMatch[1]);
    const body = await readJsonBody(req);
    try {
      const result = await elaboration.adjustElaborationIngredientStock(id, body, currentUser);
      if (!result) {
        sendError(res, 404, 'Insumo de elaboración no encontrado.');
        return true;
      }
      sseHub?.broadcast('elaboration:changed', { action: body.mode || 'adjust', id });
      sendJson(res, 200, result);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const ingMatch = pathname.match(/^\/api\/elaboration\/ingredients\/([^/]+)$/);
  if (ingMatch) {
    const id = decodeURIComponent(ingMatch[1]);
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      try {
        const updated = await elaboration.updateElaborationIngredient(id, body);
        if (!updated) {
          sendError(res, 404, 'Insumo de elaboración no encontrado.');
          return true;
        }
        sseHub?.broadcast('elaboration:changed', { action: 'ingredient-updated', id: updated.id });
        sendJson(res, 200, updated);
      } catch (err) {
        sendRouteError(res, err, 400);
      }
      return true;
    }
    if (method === 'DELETE') {
      try {
        const removed = await elaboration.deleteElaborationIngredient(id);
        if (!removed) {
          sendError(res, 404, 'Insumo de elaboración no encontrado.');
          return true;
        }
        sseHub?.broadcast('elaboration:changed', { action: 'ingredient-deleted', id: removed.id });
        sendJson(res, 200, { ok: true, removed });
      } catch (err) {
        sendRouteError(res, err, 409);
      }
      return true;
    }
  }

  // Productos elaborados y recetas
  if (method === 'GET' && pathname === '/api/elaboration/products') {
    const onlyActive = urlObj.searchParams.get('active') === '1';
    const channel = urlObj.searchParams.get('channel') || null;
    const list = await elaboration.getElaboratedProducts({ onlyActive, channel });
    sendJson(res, 200, list);
    return true;
  }

  if (method === 'POST' && pathname === '/api/elaboration/products') {
    const body = await readJsonBody(req);
    try {
      const created = await elaboration.createElaboratedProduct(body, currentUser);
      sseHub?.broadcast('elaboration:changed', { action: 'product-created', id: created.id });
      sendJson(res, 201, created);
    } catch (err) {
      sendRouteError(res, err, 400);
    }
    return true;
  }

  const prodMatch = pathname.match(/^\/api\/elaboration\/products\/([^/]+)$/);
  if (prodMatch) {
    const id = decodeURIComponent(prodMatch[1]);
    if (method === 'GET') {
      const item = await elaboration.getElaboratedProductById(id);
      if (!item) {
        sendError(res, 404, 'Producto elaborado no encontrado.');
        return true;
      }
      sendJson(res, 200, item);
      return true;
    }
    if (method === 'PUT') {
      const body = await readJsonBody(req);
      try {
        const updated = await elaboration.updateElaboratedProduct(id, body, currentUser);
        if (!updated) {
          sendError(res, 404, 'Producto elaborado no encontrado.');
          return true;
        }
        sseHub?.broadcast('elaboration:changed', { action: 'product-updated', id: updated.id });
        sendJson(res, 200, updated);
      } catch (err) {
        sendRouteError(res, err, 400);
      }
      return true;
    }
    if (method === 'DELETE') {
      try {
        const removed = await elaboration.deleteElaboratedProduct(id);
        if (!removed) {
          sendError(res, 404, 'Producto elaborado no encontrado.');
          return true;
        }
        sseHub?.broadcast('elaboration:changed', { action: 'product-deleted', id: removed.id });
        sendJson(res, 200, { ok: true, removed });
      } catch (err) {
        sendRouteError(res, err, 409);
      }
      return true;
    }
  }

  // Productos elaborados vendidos (TPV y Restaurante)
  if (method === 'GET' && pathname === '/api/elaboration/sold-products') {
    const limit = Number(urlObj.searchParams.get('limit')) || 500;
    const list = await elaboration.getSoldElaboratedProducts({ limit });
    sendJson(res, 200, list);
    return true;
  }

  // Historial de movimientos del Inventario de Elaboración
  if (method === 'GET' && pathname === '/api/elaboration/movements') {
    const limit = Number(urlObj.searchParams.get('limit')) || 300;
    const ingredientId = urlObj.searchParams.get('ingredientId') || null;
    const list = await elaboration.getElaborationMovements({ limit, ingredientId });
    sendJson(res, 200, list);
    return true;
  }

  if (method === 'GET' && pathname === '/api/elaboration/movements/pdf') {
    const [movements, config] = await Promise.all([
      elaboration.getElaborationMovements({ limit: 500 }),
      storage.getConfig()
    ]);
    const pdfBuffer = await generateElaborationMovementsPdfBuffer(movements, config);
    const disposition = urlObj.searchParams.get('download') === '1' ? 'attachment' : 'inline';
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Length': pdfBuffer.length,
      'Content-Disposition': `${disposition}; filename="historial-inventario-elaboracion.pdf"`,
      'Cache-Control': 'no-store'
    });
    res.end(pdfBuffer);
    return true;
  }

  return false;
}

module.exports = {
  handleElaborationRoutes
};
