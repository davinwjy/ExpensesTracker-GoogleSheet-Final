import React from 'react';
import { useFinance } from '../context/FinanceContext';
import { formatCurrency, hideDigits } from '../lib/formatters';

interface PrivacyValueProps {
  amount: number;
  currency?: string;
  className?: string;
  customFormat?: (amount: number) => string;
  prefix?: string;
  suffix?: string;
}

export const PrivacyValue: React.FC<PrivacyValueProps> = ({
  amount,
  currency = 'IDR',
  className = '',
  customFormat,
  prefix = '',
  suffix = '',
}) => {
  const { isPrivacyMode } = useFinance();

  const formattedStr = customFormat
    ? customFormat(amount)
    : formatCurrency(amount, currency);

  return (
    <span
      className={`inline-block tabular-nums ${className}`}
    >
      {prefix}{hideDigits(formattedStr, isPrivacyMode)}{suffix}
    </span>
  );
};
