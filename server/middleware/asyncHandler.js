function wrapHandlers(handlers) {
  return Object.fromEntries(
    Object.entries(handlers).map(([name, handler]) => [
      name,
      (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next)
    ])
  );
}

module.exports = { wrapHandlers };
