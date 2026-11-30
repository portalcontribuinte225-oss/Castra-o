// An error the routes answer with its status and its message, written for the person.
export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}
