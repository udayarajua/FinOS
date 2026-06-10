export function normalizeCategoryName(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .replace(/s$/, "");
}

export function similarity(a, b) {
  const left = normalizeCategoryName(a);
  const right = normalizeCategoryName(b);
  if (!left || !right) return 0;
  if (left === right) return 1;

  const matrix = Array.from({ length: left.length + 1 }, (_, row) => [row]);
  for (let column = 1; column <= right.length; column += 1) matrix[0][column] = column;

  for (let row = 1; row <= left.length; row += 1) {
    for (let column = 1; column <= right.length; column += 1) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1;
      matrix[row][column] = Math.min(
        matrix[row - 1][column] + 1,
        matrix[row][column - 1] + 1,
        matrix[row - 1][column - 1] + cost
      );
    }
  }

  const distance = matrix[left.length][right.length];
  return 1 - distance / Math.max(left.length, right.length);
}

export function findSimilarCategory(categories, name) {
  return categories.find((category) => similarity(category.name, name) >= 0.82);
}

export function categorySubcategories(categories, transactions, categoryName = "") {
  const category = categories.find((item) => item.name.toLowerCase() === String(categoryName).toLowerCase());
  const fromCategory = category?.subcategories || [];
  const fromTransactions = transactions
    .filter((transaction) => !categoryName || transaction.category.toLowerCase() === String(categoryName).toLowerCase())
    .map((transaction) => transaction.subcategory)
    .filter(Boolean);
  return [...new Set([...fromCategory, ...fromTransactions])].sort((a, b) => a.localeCompare(b));
}

export function merchantSuggestion(transactions, description) {
  const query = String(description || "").trim().toLowerCase();
  if (query.length < 3) return null;
  return [...transactions]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .find((transaction) => String(transaction.description || "").toLowerCase().includes(query));
}
