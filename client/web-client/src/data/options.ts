import type { VehicleColor, VehicleType } from '@/types'
export const vehicleTypes: VehicleType[] = [
  'Car', 'Sedan', 'Hatchback', 'Crossover', 'SUV', 'MPV', 'Pickup', 'Pickup Truck',
  'Van', 'Motorcycle', 'Tricycle', 'Bus', 'Truck', 'Jeepney', 'Other',
]
export const vehicleColors: VehicleColor[] = [
  'White', 'Black', 'Silver', 'Gray', 'Red', 'Blue', 'Green', 'Yellow', 'Orange',
  'Brown', 'Beige', 'Gold', 'Purple', 'Maroon', 'Other',
]
export const weekdays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
export const vehicleTypeOptions = vehicleTypes.map(v => ({ value: v, label: v }))
export const vehicleColorOptions = vehicleColors.map(v => ({ value: v, label: v }))
