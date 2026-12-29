import { createFileRoute } from '@tanstack/react-router';
import { Refused } from '~/core/commands';
import { getStorageErrorCode } from '~/lib/storage';
import { petty } from '~/petty.config';
import { deskFor, personFrom, sameOrigin } from '~/server/desk.server';
import { addReceipt } from '~/server/service';

const fail = (status: number, message: string) =>
  Response.json({ message }, { status });

export const Route = createFileRoute('/api/receipts/')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!sameOrigin(request)) return fail(403, 'This came from another site.');
        const person = await personFrom(request);
        if (!person) return fail(401, 'You’re signed out. Sign in again.');
        if (
          Number(request.headers.get('content-length') ?? 0) >
          petty.limits.fileBytes
        )
          return fail(413, 'This file is over 10 MB. Take a smaller photo.');
        const query = new URL(request.url).searchParams;
        try {
          return Response.json(
            await addReceipt(deskFor(request), person, {
              companyId: query.get('company') ?? '',
              id: query.get('id') ?? '',
              name: query.get('name') ?? '',
              hash: query.get('hash') ?? '',
              bytes: new Uint8Array(await request.arrayBuffer())
            })
          );
        } catch (error) {
          if (error instanceof Refused)
            return fail(error.code === 'role' ? 403 : 422, error.message);
          const code = getStorageErrorCode(error);
          if (code === 'StorageQuotaExceeded')
            return fail(507, 'Your company’s storage is full. Ask the owner to make room.');
          if (code === 'FileTooLarge')
            return fail(413, 'This file is over 10 MB. Take a smaller photo.');
          if (code === 'BlockedContent')
            return fail(422, 'This file was refused. Take a new photo.');
          console.error(error);
          return fail(503, 'The photo didn’t arrive. It’s still on this phone.');
        }
      }
    }
  }
});
