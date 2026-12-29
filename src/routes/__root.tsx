/// <reference types="vite/client" />
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext
} from '@tanstack/react-router';
import type { QueryClient } from '@tanstack/react-query';
import type * as React from 'react';
import { DefaultCatchBoundary } from '~/components/DefaultCatchBoundary';
import { NotFound } from '~/components/NotFound';
import { site } from '~/lib/site';
import { petty } from '~/petty.config';
import { seo } from '~/utils/seo';
import '~/styles/app.css';

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient;
}>()({
  // Site-wide defaults; each page's `seo()` overrides tags with the same name.
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { name: 'theme-color', content: petty.colors.desk },
      ...(site.googleSiteVerification
        ? [
            {
              name: 'google-site-verification',
              content: site.googleSiteVerification
            }
          ]
        : []),
      ...seo({ title: site.name, description: site.description }).meta
    ],
    links: [
      { rel: 'icon', href: '/favicon.ico', sizes: '32x32' },
      { rel: 'icon', href: '/logo.svg', type: 'image/svg+xml' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      { rel: 'manifest', href: '/site.webmanifest' }
    ]
  }),
  errorComponent: (props) => (
    <RootDocument>
      <DefaultCatchBoundary {...props} />
    </RootDocument>
  ),
  notFoundComponent: () => <NotFound />,
  component: RootComponent
});

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  );
}

/** Colors and fonts come from `petty.config.ts`, for every page at once. */
const look = `:root{${[
  ['desk', petty.colors.desk],
  ['white-sheet', petty.colors.white],
  ['yellow-sheet', petty.colors.yellow],
  ['pink-sheet', petty.colors.pink],
  ['print', petty.colors.print],
  ['hint', petty.colors.hint],
  ['pen', petty.colors.pen],
  ['wrong', petty.colors.wrong],
  ['font-display', petty.fonts.amounts],
  ['font-body', petty.fonts.text]
]
  .map(([name, value]) => `--${name}:${value}`)
  .join(';')}}`;

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang='en'>
      <head>
        <HeadContent />
        <style dangerouslySetInnerHTML={{ __html: look }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
