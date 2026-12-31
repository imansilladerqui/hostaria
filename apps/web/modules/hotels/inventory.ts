export type Category = { id: string; name: string; price: number | null };
export type Room = {
  id: string;
  number: string;
  categoryId: string;
  floor: number | null;
  price: number | null;
};
export type Inventory = {
  name: string;
  currency: string;
  canManage: boolean;
  categories: Category[];
  rooms: Room[];
};

export const money = (price: number | null, currency: string) =>
  price === null
    ? "Not set"
    : new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(price);

/** An empty field means no price. */
export const toPrice = (typed: FormDataEntryValue | undefined) => (typed ? Number(typed) : null);
