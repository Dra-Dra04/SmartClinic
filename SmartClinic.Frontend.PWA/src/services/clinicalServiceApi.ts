import { axiosClient } from './axiosClient';

export interface Service {
  id: number;
  code: string;
  name: string;
  serviceType: string;
  departmentId: number;
  departmentName: string;
  price: number | null;
  requiresPayment: boolean;
  isActive: boolean;
  createdAtUtc: string;
}
export type Categories = Record<string, string>;
export const adminUrl = '/admin/clinical-services';
export const categories = async (signal: AbortSignal) =>
  (await axiosClient.get<Categories>('/clinical-services/types', {signal})).data;
export const publicServices = async (signal: AbortSignal) =>
  (await axiosClient.get<Service[]>('/clinical-services', {signal})).data;
export const money = (price: number | null) => price == null ? 'Chưa cập nhật' :
  price === 0 ? 'Miễn phí' : price.toLocaleString('vi-VN') + ' ₫';
export const matches = (s: Service, term: string) =>
  [s.name, s.code, s.departmentName].some(v => v.toLowerCase().includes(term.trim().toLowerCase()));
