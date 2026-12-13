export interface SampleMenuItem {
  id: string;
  name: string;
  category: string;
  priceMinor: number;
  prepMinutes: number;
  recipeNote: string;
}

export interface SampleWalkthroughOrder {
  id: string;
  orderNumber: string;
  tableNumber: string;
  channel: 'DINE_IN' | 'TAKEAWAY';
  kitchenStatus: 'PENDING' | 'PREPARING' | 'READY' | 'SERVED';
  items: Array<{ name: string; qty: number; lineMinor: number }>;
  elapsedMinutes: number;
}

export const SAMPLE_OUTLET = {
  name: 'Dhaka Heritage Kitchen (Sample Preview)',
  location: 'Banani Road 11, Dhaka',
  currency: 'BDT',
  vatRateBps: 500,
  serviceChargeBps: 500,
};

export const SAMPLE_MENU_ITEMS: SampleMenuItem[] = [
  {
    id: 'sample_kacchi',
    name: 'Kacchi Mutton Biryani (Full)',
    category: 'Signature Biryani',
    priceMinor: 48000,
    prepMinutes: 14,
    recipeNote: 'Deducts Basmati Rice 220g, Mutton 180g, Ghee 25ml',
  },
  {
    id: 'sample_burger',
    name: 'Smoky Beef Smash Burger',
    category: 'Grill & Burgers',
    priceMinor: 36000,
    prepMinutes: 10,
    recipeNote: 'Deducts Beef Patty 150g, Brioche Bun 1pcs, Cheddar 30g',
  },
  {
    id: 'sample_pizza',
    name: 'BBQ Chicken Thin Crust (12")',
    category: 'Artisan Pizza',
    priceMinor: 79000,
    prepMinutes: 16,
    recipeNote: 'Deducts Dough Ball 280g, Chicken Breast 140g, Mozzarella 110g',
  },
  {
    id: 'sample_borhani',
    name: 'Mint Masala Borhani (Glass)',
    category: 'Beverages',
    priceMinor: 11000,
    prepMinutes: 2,
    recipeNote: 'Deducts Sour Yogurt 160ml, Fresh Mint 10g',
  },
  {
    id: 'sample_latte',
    name: 'Iced Caramel Espresso',
    category: 'Beverages',
    priceMinor: 24000,
    prepMinutes: 4,
    recipeNote: 'Deducts Espresso Beans 18g, Fresh Milk 180ml',
  },
  {
    id: 'sample_platter',
    name: 'Tandoori Platter for Two',
    category: 'Grill & Burgers',
    priceMinor: 92000,
    prepMinutes: 18,
    recipeNote: 'Deducts Chicken Tikka 320g, Naan 2pcs, Garlic Sauce 40ml',
  },
];

export const INITIAL_SAMPLE_KDS_TICKETS: SampleWalkthroughOrder[] = [
  {
    id: 'kds_sample_1',
    orderNumber: 'ORD-2084',
    tableNumber: 'T-04',
    channel: 'DINE_IN',
    kitchenStatus: 'PENDING',
    items: [
      { name: 'Kacchi Mutton Biryani (Full)', qty: 2, lineMinor: 96000 },
      { name: 'Mint Masala Borhani (Glass)', qty: 2, lineMinor: 22000 },
    ],
    elapsedMinutes: 3,
  },
  {
    id: 'kds_sample_2',
    orderNumber: 'ORD-2083',
    tableNumber: 'T-02',
    channel: 'DINE_IN',
    kitchenStatus: 'PREPARING',
    items: [
      { name: 'BBQ Chicken Thin Crust (12")', qty: 1, lineMinor: 79000 },
      { name: 'Iced Caramel Espresso', qty: 2, lineMinor: 48000 },
    ],
    elapsedMinutes: 11,
  },
];
