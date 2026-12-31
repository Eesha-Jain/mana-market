import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { AuthProvider } from '@/contexts/AuthContext';
import { InventoryProvider } from '@/contexts/InventoryContext';
import { TagsProvider } from '@/contexts/TagsContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { UserSettingsProvider } from '@/contexts/UserSettingsContext';
import { SearchProcessor } from '@/components/upload/SearchProcessor';
import './globals.css';

const cinzel = localFont({
  src: './fonts/cinzel-latin.woff2',
  weight: '400',
  display: 'swap',
  variable: '--font-cinzel',
});

const cinzelDecorative = localFont({
  src: './fonts/cinzel-decorative-latin.woff2',
  weight: '400',
  display: 'swap',
  variable: '--font-cinzel-decorative',
});

const cormorantGaramond = localFont({
  src: './fonts/cormorant-garamond-latin.woff2',
  weight: '300 500',
  display: 'swap',
  variable: '--font-cormorant-garamond',
});

export const metadata: Metadata = {
  title: 'Mana Market',
  description: 'Upload inventory, price from catalog data, and list across marketplaces.',
  icons: {
    icon: '/logo.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${cinzel.variable} ${cinzelDecorative.variable} ${cormorantGaramond.variable}`} suppressHydrationWarning>
        <ToastProvider>
          <AuthProvider>
            <UserSettingsProvider>
              <InventoryProvider>
                <SearchProcessor />
                <TagsProvider>{children}</TagsProvider>
              </InventoryProvider>
            </UserSettingsProvider>
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
