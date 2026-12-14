import { create } from 'zustand';
import type { ProductCategory } from '../types/quote';

export interface InspectTarget {
  productId?: string;
  model: string;
  name: string;
  category: ProductCategory;
  specs?: string;
  unit?: string;
  image?: string;
  isCustom?: boolean;
  quantity?: number;
}

interface InspectorState {
  target: InspectTarget | null;
  inspect: (target: InspectTarget) => void;
  close: () => void;
}

export const useInspectorStore = create<InspectorState>((set) => ({
  target: null,
  inspect: (target) => set({ target }),
  close: () => set({ target: null }),
}));
