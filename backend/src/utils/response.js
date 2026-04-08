'use strict';

/** Respuesta de éxito estándar */
const ok = (res, data, meta = {}) =>
  res.json({ success: true, data, ...meta });

/** Respuesta paginada */
const paginated = (res, data, total, page, limit) =>
  res.json({
    success: true,
    data,
    pagination: {
      total,
      page: parseInt(page),
      limit: parseInt(limit),
      pages: Math.ceil(total / limit)
    }
  });

/** Error de validación */
const validationError = (res, errors) =>
  res.status(422).json({ success: false, errors });

/** No encontrado */
const notFound = (res, msg = 'Recurso no encontrado') =>
  res.status(404).json({ success: false, error: msg });

/** Forbidden */
const forbidden = (res, msg = 'Acceso denegado') =>
  res.status(403).json({ success: false, error: msg });

/** Error del servidor */
const serverError = (res, msg = 'Error interno') =>
  res.status(500).json({ success: false, error: msg });

/** Conflict */
const conflict = (res, msg) =>
  res.status(409).json({ success: false, error: msg });

module.exports = { ok, paginated, validationError, notFound, forbidden, serverError, conflict };
