import { z } from 'zod';
import { REGISTRATION_VEHICLE_TYPES } from '@/src/data/vehicleCatalog';

const VEHICLE_TYPE_OPTIONS = [
  'Car',
  'Motorcycle',
  'SUV',
  'Truck',
  'Van',
  'Other',
] as const;

export const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address.'),
  password: z.string().min(4, 'Password must be at least 4 characters.'),
});

export type LoginSchema = z.infer<typeof loginSchema>;

const imageUriSchema = z
  .string()
  .refine(
    (value) => {
      const v = value.toLowerCase();
      return /\.(jpg|jpeg|png)(\?.*)?$/.test(v) || /^data:image\/(jpeg|jpg|png);/.test(v) || v.startsWith('file:') || v.startsWith('content:') || v.startsWith('ph://');
    },
    { message: 'Only JPG, JPEG, and PNG images are supported.' }
  );
export const registerSchema = z
  .object({
    name: z.string().min(2, 'Name is required.'),
    email: z.string().email('Please enter a valid email address.'),
    phone: z
      .string()
      .transform((v) => v.replace(/\D/g, '').replace(/^63/, '').replace(/^0/, ''))
      .refine((v) => /^9\d{9}$/.test(v), 'Enter a valid PH mobile number (10 digits starting with 9).'),
    gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say'], {
      error: 'Please select a gender.',
    }),
    idType: z.enum(['national_id', 'drivers_license', 'other_valid_id'], {
      error: 'Please select a valid ID type.',
    }),
    profileImageUri: imageUriSchema.min(1, 'Profile image is required.'),
    idImageUri: imageUriSchema.min(1, 'Valid ID image is required.'),
    idBackImageUri: imageUriSchema.min(1, 'Valid ID back image is required.'),
    password: z.string().min(6, 'Password must be at least 6 characters.'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export type RegisterSchema = z.infer<typeof registerSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address.'),
});

export type ForgotPasswordSchema = z.infer<typeof forgotPasswordSchema>;


export const vehicleSchema = z.object({
  plateNumber: z.string().min(3, 'Plate number is required.'),
  type: z.enum(VEHICLE_TYPE_OPTIONS),
  brand: z.string().min(1, 'Brand is required.'),
  model: z.string().min(1, 'Model is required.'),
  color: z.string().min(1, 'Color is required.'),
  photoUrl: imageUriSchema.optional().or(z.literal('')),
});

export type VehicleSchema = z.infer<typeof vehicleSchema>;

export const registerVehicleSchema = z.object({
  plateNumber: z.string().trim().min(3, 'Plate number is required.'),
  type: z.enum(REGISTRATION_VEHICLE_TYPES, {
    error: 'Please select a vehicle type.',
  }),
  brand: z.string().min(1, 'Brand is required.'),
  model: z.string().trim().min(1, 'Model is required.'),
  color: z.string().min(1, 'Color is required.'),
  photoUrl: imageUriSchema.optional().or(z.literal('')),
});

export type RegisterVehicleSchema = z.infer<typeof registerVehicleSchema>;

export const visitorPassSchema = z
  .object({
    visitorName: z.string().trim().min(2, 'Visitor name is required.'),
    visitorPhone: z
      .string()
      .optional()
      .refine((v) => {
        if (!v) return true;
        const digits = v.replace(/\D/g, '').replace(/^63/, '').replace(/^0/, '');
        return /^9\d{9}$/.test(digits);
      }, 'Enter a valid PH mobile number (10 digits starting with 9).'),
    purpose: z.string().trim().min(3, 'Purpose is required.'),
    vehiclePhotoUrl: imageUriSchema.min(1, 'Vehicle image is required.'),
    vehiclePlate: z.string().trim().min(3, 'Plate number is required.'),
    vehicleType: z.enum(REGISTRATION_VEHICLE_TYPES, {
      error: 'Please select a vehicle type.',
    }),
    vehicleBrand: z.string().min(1, 'Brand is required.'),
    vehicleModel: z.string().trim().min(1, 'Model is required.'),
    vehicleColor: z.string().min(1, 'Color is required.'),
    scheduledStart: z.string().min(1, 'Start date/time is required.'),
    scheduledEnd: z.string().min(1, 'End date/time is required.'),
    notes: z.string().optional(),
  })
  .refine(
    (data) => {
      const start = new Date(data.scheduledStart);
      const end = new Date(data.scheduledEnd);
      return !isNaN(start.getTime()) && !isNaN(end.getTime()) && end > start;
    },
    {
      message: 'End time must be after start time.',
      path: ['scheduledEnd'],
    }
  );

export type VisitorPassSchema = z.infer<typeof visitorPassSchema>;
