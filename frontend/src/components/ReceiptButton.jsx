import { useState } from 'react';
import { canHaveReceipt, downloadReceipt } from '../utils/receipt';

/** Downloads the receipt for a paid request; renders nothing for unpaid ones */
export default function ReceiptButton({ request }) {
  const [error, setError] = useState('');
  if (!canHaveReceipt(request)) return null;

  const save = async () => {
    setError('');
    try {
      await downloadReceipt(request);
    } catch {
      setError('Could not create your receipt. Try again, or take a screenshot of this page.');
    }
  };

  return (
    <>
      <button type="button" className="cp-btn cp-btn--ghost cp-btn--block" onClick={save}>Download receipt</button>
      {error && <p className="cp-alert cp-alert--error" role="alert">{error}</p>}
    </>
  );
}
