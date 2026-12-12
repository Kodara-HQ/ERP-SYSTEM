import { Link } from 'react-router-dom';
import { PRODUCT_NAME } from '../lib/product';

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-white">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2 px-6 py-4 text-sm text-slate-500">
        <span>© {new Date().getFullYear()} {PRODUCT_NAME}. All rights reserved</span>
        <Link className="text-slate-500 hover:text-navy" to="/privacy">Privacy policy</Link>
        <Link className="text-slate-500 hover:text-navy" to="/terms">Terms and conditions</Link>
      </div>
    </footer>
  );
}
