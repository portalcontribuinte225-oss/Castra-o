// Unexpected failures never echo provider or database messages to the client.
export function sendFailure(res, error, fallback) {
  res.status(error?.status || 500).json({ error: error?.status ? error.message : fallback });
}
