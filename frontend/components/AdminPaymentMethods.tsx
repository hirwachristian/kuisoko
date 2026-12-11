import { switchInputClass } from './admin/ui';
import React, { useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { z } from 'zod';
import MtnBadge from './MtnBadge';

const phoneSchema = z.string().regex(/^07\d{8}$/, "Phone number must be 10 digits starting with 07");
const codeSchema = z.string().regex(/^\d{6}$/, "Merchant code must be 6 digits");
// Cash on Delivery has no phone/merchant code - just a short customer-facing note.
const noteSchema = z.string().trim().min(1, "Enter a short note (e.g. Pay when it arrives)");

const AdminPaymentMethods: React.FC = () => {
  const { paymentMethods, updatePaymentMethods } = useAppContext();
  const [selectedType, setSelectedType] = useState('MTN');
  const [methodDetail, setMethodDetail] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleAddPayment = () => {
    setError(null);
    const schema = selectedType === 'Momo Pay' ? codeSchema : selectedType === 'Cash on Delivery' || selectedType === 'Wallet' ? noteSchema : phoneSchema;
    const result = schema.safeParse(methodDetail);

    if (!result.success) {
      const issues = result.error.issues;
      setError(issues && issues.length > 0 ? issues[0].message : 'Invalid input');
      return;
    }

    const methods = Array.isArray(paymentMethods) ? paymentMethods : [];
    updatePaymentMethods([...methods, { name: selectedType, enabled: true, detail: methodDetail }]);
    setMethodDetail('');
  };

  const handleDeletePayment = (methodName: string, methodDetail: string) => {
    updatePaymentMethods(paymentMethods.filter(method => !(method.name === methodName && method.detail === methodDetail)));
  };

  const handleTogglePayment = (methodName: string, methodDetail: string) => {
    updatePaymentMethods(paymentMethods.map(method => 
        (method.name === methodName && method.detail === methodDetail) ? { ...method, enabled: !method.enabled } : method
    ));
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">Payment methods</h3>
      <p className="-mt-3 mb-4 text-sm text-slate-500 dark:text-slate-400">What shoppers can choose at checkout. Switch one off to hide it without deleting it.</p>
      <div className="space-y-4">
        <div className="flex gap-2 flex-wrap">
          <select value={selectedType} onChange={(e) => { setSelectedType(e.target.value); setError(null); }} className="px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100">
             <option value="MTN">MTN</option>
             <option value="Airtel">Airtel</option>
             <option value="Momo Pay">Momo Pay</option>
             <option value="Paypack">Paypack</option>
             <option value="Cash on Delivery">Cash on Delivery</option>
             <option value="Wallet">Wallet</option>
          </select>
          <div className="flex-1">
            <input
              value={methodDetail}
              onChange={(e) => { setMethodDetail(e.target.value); setError(null); }}
              className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100"
              placeholder={selectedType === 'Momo Pay' ? 'Enter Code' : selectedType === 'Cash on Delivery' ? 'e.g. Pay when it arrives' : selectedType === 'Wallet' ? 'e.g. Pay from wallet balance' : 'Enter Number'}
            />
            {error && <p className="text-rose-600 dark:text-rose-400 text-sm mt-1">{error}</p>}
          </div>
          <button onClick={handleAddPayment} className="h-[42px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors">Add method</button>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {paymentMethods?.map(method => (
            <div key={method.name + method.detail} className="flex justify-between items-center gap-3 px-3.5 py-3 text-sm text-slate-700 dark:text-slate-200">
              <div className="flex items-center gap-3">
                <input type="checkbox" role="switch" className={switchInputClass} aria-label={`${method.enabled ? 'Disable' : 'Enable'} ${method.name}`} checked={method.enabled} onChange={() => handleTogglePayment(method.name, method.detail)} />
                {/mtn/i.test(method.name) && <MtnBadge />}
                <span className={method.enabled ? '' : 'text-slate-400'}><span className="font-medium text-slate-900 dark:text-white">{method.name}</span> <span className="text-slate-500 dark:text-slate-400">· {method.detail}</span></span>
              </div>
              <button onClick={() => handleDeletePayment(method.name, method.detail)} className="shrink-0 h-8 px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 transition-colors">Delete</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default AdminPaymentMethods;
