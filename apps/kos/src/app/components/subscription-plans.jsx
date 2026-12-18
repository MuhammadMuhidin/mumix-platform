import { Children } from 'react';

/** @param {{children?: import('react').ReactNode}} props */
export default function SubscriptionPlans({ children }) {
  return Children.count(children) > 0
    ? <div className="mumix-subscription-grid" data-reveal-group>{children}</div>
    : <p className="mumix-subscription-empty">Belum ada paket yang tersedia.</p>;
}
