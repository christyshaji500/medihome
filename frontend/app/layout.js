import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/public-sans';
import '@fontsource-variable/martian-mono';
import './globals.css';
import Providers from './providers';
import ServiceWorker from './sw-register';

export const metadata = {
  title: { default: 'Medihome — Hospital management', template: '%s' },
  description: 'Registration, consultations, lab, pharmacy, billing, inpatient wards and home care for your hospital in one place.',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
  appleWebApp: { capable: true, title: 'Medihome', statusBarStyle: 'default' },
};

export const viewport = { themeColor: '#0F2A2E' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
        <ServiceWorker />
      </body>
    </html>
  );
}
