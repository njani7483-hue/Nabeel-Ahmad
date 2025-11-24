import React, { useState } from 'react';
import { UPAISA_NUMBER, Resolution } from '../types';
import { Icons } from './Icon';

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  resolution: Resolution;
  isMonthly?: boolean;
  isYearly?: boolean;
}

const PaymentModal: React.FC<PaymentModalProps> = ({ 
  isOpen, onClose, onConfirm, resolution, isMonthly, isYearly 
}) => {
  const [transactionId, setTransactionId] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);

  if (!isOpen) return null;

  let amount = "0";
  let title = "";
  
  if (isMonthly) {
    amount = "$30";
    title = "Monthly Premium Subscription";
  } else if (isYearly) {
    amount = "$300";
    title = "Yearly Premium Subscription";
  } else {
    // Per single download
    if (resolution === Resolution.RES_720P) amount = "$1";
    if (resolution === Resolution.RES_1080P) amount = "$2";
    if (resolution === Resolution.RES_4K) amount = "$5"; // Assumed price for 4K based on tiers
    title = `Purchase ${resolution} Download`;
  }

  const handleVerify = () => {
    if (!transactionId) return;
    setIsVerifying(true);
    // Simulate API verification
    setTimeout(() => {
      setIsVerifying(false);
      onConfirm();
    }, 1500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 w-full max-w-md shadow-2xl relative">
        <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-white">
          <Icons.Close size={24} />
        </button>

        <div className="text-center mb-6">
          <div className="mx-auto w-12 h-12 bg-green-500/20 rounded-full flex items-center justify-center mb-4">
            <Icons.Payment className="text-green-400" size={24} />
          </div>
          <h2 className="text-2xl font-bold text-white mb-2">{title}</h2>
          <p className="text-gray-400">Total Amount: <span className="text-green-400 font-bold text-xl">{amount}</span></p>
        </div>

        <div className="bg-gray-800 p-4 rounded-xl mb-6 space-y-3">
          <p className="text-sm text-gray-300 font-medium">Payment Instructions:</p>
          <div className="flex items-center justify-between bg-gray-950 p-3 rounded-lg border border-gray-700">
            <span className="text-gray-400">Method</span>
            <span className="text-white font-bold">UPAISA Direct</span>
          </div>
          <div className="flex items-center justify-between bg-gray-950 p-3 rounded-lg border border-gray-700">
            <span className="text-gray-400">Account No.</span>
            <span className="text-white font-bold tracking-wider">{UPAISA_NUMBER}</span>
          </div>
          <p className="text-xs text-gray-500 mt-2">
            Please transfer the exact amount to the account above and enter the Transaction ID below for verification.
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-400 mb-1">Transaction ID / Reference No.</label>
            <input 
              type="text" 
              value={transactionId}
              onChange={(e) => setTransactionId(e.target.value)}
              placeholder="e.g. 832910..."
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-green-500 transition-colors"
            />
          </div>

          <button 
            onClick={handleVerify}
            disabled={!transactionId || isVerifying}
            className={`w-full py-3 rounded-lg font-bold flex items-center justify-center gap-2 transition-all ${
              !transactionId || isVerifying 
                ? 'bg-gray-700 text-gray-500 cursor-not-allowed' 
                : 'bg-green-600 hover:bg-green-500 text-white shadow-lg shadow-green-900/50'
            }`}
          >
            {isVerifying ? 'Verifying...' : 'Verify Payment'}
            {!isVerifying && <Icons.Check size={20} />}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PaymentModal;
