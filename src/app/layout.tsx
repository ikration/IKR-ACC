import type { Metadata, Viewport } from 'next';
import './globals.css';
import './feedback.css';
import { RegisterSW } from '@/components/RegisterSW';
import { Feedback } from '@/components/Feedback';

export const metadata: Metadata = {
  title: 'IKR Accounts',
  description: 'Partner accounts portal',
  applicationName: 'IKR Accounts',
  appleWebApp: { capable: true, title: 'IKR Accounts', statusBarStyle: 'default' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#e8642a' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <RegisterSW />
        <Feedback />
      </body>
    </html>
  );
}
