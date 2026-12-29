import { createFileRoute } from '@tanstack/react-router';
import { deskFor, personFrom } from '~/server/desk.server';
import { readReceipt } from '~/server/service';

// Someone who may not see a receipt gets the same answer as for a made-up id.
const missing = () =>
  new Response('There is no such receipt.', {
    status: 404,
    headers: { 'cache-control': 'no-store' }
  });

export const Route = createFileRoute('/api/receipts/$id')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const person = await personFrom(request);
        if (!person) return missing();
        const found = await readReceipt(deskFor(request), person, params.id);
        if (!found) return missing();
        const pdf = found.receipt.type === 'application/pdf';
        const headers = {
          'content-type': found.receipt.type,
          'content-disposition': `inline; filename="receipt.${pdf ? 'pdf' : 'jpg'}"`,
          'x-content-type-options': 'nosniff',
          'content-security-policy': pdf
            ? "default-src 'none'; object-src 'self'; plugin-types application/pdf; frame-ancestors 'self'"
            : "default-src 'none'; sandbox",
          // Kept by this browser, but every view asks the server again.
          'cache-control': 'private, no-cache',
          etag: `"${found.receipt.id}"`
        };
        if (request.headers.get('if-none-match') === headers.etag)
          return new Response(null, { status: 304, headers });
        const file = await found.open();
        return file ? new Response(file.body, { headers }) : missing();
      }
    }
  }
});
