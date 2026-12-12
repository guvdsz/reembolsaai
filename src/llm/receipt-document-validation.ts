export function isValidCnpj(value: string | null | undefined): boolean {
  if (!value || !/^[\d./\s-]+$/.test(value)) {
    return false;
  }

  const digits = value.replace(/\D/g, "");
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) {
    return false;
  }

  const firstDigit = calculateDigit(
    digits.slice(0, 12),
    [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  );
  const secondDigit = calculateDigit(
    digits.slice(0, 13),
    [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  );

  return (
    firstDigit === Number(digits[12]) && secondDigit === Number(digits[13])
  );
}

export function isValidFiscalAccessKey(
  value: string | null | undefined,
  issuerCnpj: string | null | undefined,
): boolean {
  if (!value || !/^\d{44}$/.test(value) || /^(\d)\1{43}$/.test(value)) {
    return false;
  }

  const keyCnpj = value.slice(6, 20);
  if (!isValidCnpj(keyCnpj) || !isValidCnpj(issuerCnpj)) {
    return false;
  }

  const normalizedIssuerCnpj = issuerCnpj?.replace(/\D/g, "");
  if (keyCnpj !== normalizedIssuerCnpj) {
    return false;
  }

  let weight = 2;
  let sum = 0;
  for (let index = 42; index >= 0; index -= 1) {
    sum += Number(value[index]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }

  const remainder = sum % 11;
  const checkDigit = remainder < 2 ? 0 : 11 - remainder;
  return checkDigit === Number(value[43]);
}

function calculateDigit(value: string, weights: number[]): number {
  let sum = 0;
  for (let index = 0; index < value.length; index += 1) {
    sum += Number(value[index]) * (weights[index] ?? 0);
  }
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}
