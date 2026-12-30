import type { HoldingType } from '../types';

/**
 * The built-in class for money held in other currencies. It used to be "USD Holdings & Cash"
 * (one class per currency); it is now one class whose assets each carry their own currency,
 * so USD, SGD, EUR... sit side by side. Its id stays 'USD' so existing assets keep their class.
 */
export const FOREX_CLASS_ID = 'USD';
export const FOREX_CLASS_LABEL = 'Forex Holdings & Cash';
export const FOREX_CLASS_EXAMPLE = 'e.g. USD, SGD, EUR cash';

/** Labels the class had before; a label the user typed themselves is left alone. */
const OLD_FOREX_LABELS = ['usd holdings & cash', 'usd cash buffer', 'usd holdings', 'usd cash'];

/** True when the assets of this class each pick their own currency. */
export function isMultiCurrencyClass(type?: { id?: string; multiCurrency?: boolean } | null): boolean {
  return !!type && (type.multiCurrency === true || type.id === FOREX_CLASS_ID);
}

/** Brings a saved list of asset classes up to date (see FOREX_CLASS_ID). Safe to run on every load. */
export function upgradeHoldingTypes(list: HoldingType[]): HoldingType[] {
  return list.map((type) => {
    if (type.id !== FOREX_CLASS_ID) return type;
    const isOldLabel = OLD_FOREX_LABELS.includes(String(type.label || '').trim().toLowerCase());
    const isOldExample = /wise usd balance|broker cash/i.test(String(type.example || ''));
    return {
      ...type,
      multiCurrency: true,
      label: isOldLabel || !type.label ? FOREX_CLASS_LABEL : type.label,
      // Only the old built-in text is replaced; an examples line the user cleared stays empty
      example: isOldExample ? FOREX_CLASS_EXAMPLE : type.example,
    };
  });
}
