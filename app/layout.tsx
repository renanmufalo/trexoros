import Link from 'next/link';
import './globals.css';

export const metadata = { title: 'Trexoros Jobs', description: 'Search healthcare jobs' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><header className="site-header"><div className="container header-inner"><Link className="brand" href="/">TREXOROS</Link><nav><Link href="/">Search Jobs</Link><a href="#alerts">Job Alerts</a><a href="#about">About</a></nav></div></header>{children}<footer><div className="container">© {new Date().getFullYear()} Trexoros Health</div></footer></body></html>;
}
