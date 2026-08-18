import { ArrowRightLeft, Clock3 } from 'lucide-react';

export function SwapPage() {
  return (
    <div className="page page-narrow">
      <section className="coming-soon panel">
        <div className="coming-soon-icon"><ArrowRightLeft size={23} /></div>
        <div className="eyebrow"><Clock3 size={14} /> Next on MomoSwap</div>
        <h1>Swap is coming soon</h1>
        <p>
          The first milestone is focused on getting test liquidity on-chain. Token swaps will be available here next.
        </p>
        <span className="status-pill">In development</span>
      </section>
    </div>
  );
}
