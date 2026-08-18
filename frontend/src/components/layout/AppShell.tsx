import { Droplets, FlaskConical, ArrowRightLeft, ExternalLink } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { ConnectButton } from '../wallet/ConnectButton';

const navItems = [
  { to: '/liquidity', label: 'Liquidity', icon: Droplets },
  { to: '/tokens', label: 'Supported tokens', icon: FlaskConical },
  { to: '/swap', label: 'Swap', icon: ArrowRightLeft },
];

export function AppShell() {
  return (
    <div className="app">
      <header className="header">
        <div className="header-inner">
          <div className="header-left">
            <NavLink to="/liquidity" className="brand">
              <span className="brand-mark"><Droplets size={16} /></span>
              <span>MomoSwap</span>
            </NavLink>
            <nav className="nav">
              {navItems.map((item) => {
                const Icon = item.icon;
                return <NavLink key={item.to} to={item.to} className={({ isActive }) => `nav-link${isActive ? ' nav-link--active' : ''}`}><Icon size={15} />{item.label}</NavLink>;
              })}
            </nav>
          </div>
          <ConnectButton />
        </div>
      </header>
      <main className="main">
        <Outlet />
      </main>
      <footer className="footer">
        <span>MomoSwap testnet</span>
        <a href="https://sepolia.etherscan.io" target="_blank" rel="noreferrer">Sepolia Explorer <ExternalLink size={12} /></a>
      </footer>
    </div>
  );
}
