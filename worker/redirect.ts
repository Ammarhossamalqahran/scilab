// The old host, kept alive: every request is answered with a permanent redirect to the same path
// on the new host, so links in older videos and posts keep working.
import site from '../site.config.json';

export default {
  fetch(request: Request): Response {
    const incoming = new URL(request.url);
    const target = new URL(`${incoming.pathname}${incoming.search}`, site.url);
    return Response.redirect(target.toString(), 301);
  },
};
