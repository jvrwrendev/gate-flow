import { useEffect, useRef, useState } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import * as vehiclesService from '@/src/services/vehicles';
import type { PlateRecognitionResult } from '@/src/services/vehicles';
import type { PlateCameraCapture } from '@/src/components/shared/plate-camera-scanner';
import type { RegisterVehicleSchema } from '@/src/lib/schemas';

export type PlateScanState =
  | { status: 'scanning' }
  | { status: 'success'; result: PlateRecognitionResult }
  | { status: 'error'; message: string }
  | null;

export interface VehiclePlateScanController {
  scanState: PlateScanState;
  scannerOpen: boolean;
  setScannerOpen: (open: boolean) => void;
  detectedPlateOpen: boolean;
  setDetectedPlateOpen: (open: boolean) => void;
  isScanning: boolean;
  handlePhotoChange: (uri: string | undefined) => void;
  handleScannerCapture: (capture: PlateCameraCapture) => void;
  markPlateManuallyEdited: () => void;
  clearPlateScan: () => void;
}

export function useVehiclePlateScan(
  form: UseFormReturn<RegisterVehicleSchema>
): VehiclePlateScanController {
  const { setValue, getValues, clearErrors } = form;
  const [scannerOpen, setScannerOpen] = useState(false);
  const [detectedPlateOpen, setDetectedPlateOpen] = useState(false);
  const [scanState, setScanState] = useState<PlateScanState>(null);
  const scanRequestRef = useRef(0);
  const autoFilledPlateRef = useRef<string | null>(null);
  const detectedPopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearDetectedPopupTimer = () => {
    if (detectedPopupTimerRef.current) {
      clearTimeout(detectedPopupTimerRef.current);
      detectedPopupTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      scanRequestRef.current += 1;
      if (detectedPopupTimerRef.current) {
        clearTimeout(detectedPopupTimerRef.current);
      }
    };
  }, []);

  const clearPlateScan = () => {
    scanRequestRef.current += 1;
    clearDetectedPopupTimer();
    autoFilledPlateRef.current = null;
    setDetectedPlateOpen(false);
    setScanState(null);
  };

  const handlePhotoChange = (uri: string | undefined) => {
    const requestId = ++scanRequestRef.current;
    clearDetectedPopupTimer();
    setDetectedPlateOpen(false);

    if (!uri) {
      setScanState(null);
      const currentPlate = getValues('plateNumber');
      if (autoFilledPlateRef.current && currentPlate === autoFilledPlateRef.current) {
        setValue('plateNumber', '', { shouldDirty: true });
      }
      autoFilledPlateRef.current = null;
      return;
    }

    // A new photo starts a fresh scan, so clear any value tied to the previous photo.
    setValue('plateNumber', '', { shouldDirty: true });
    clearErrors('plateNumber');
    autoFilledPlateRef.current = null;
    setScanState({ status: 'scanning' });

    void (async () => {
      try {
        const result = await vehiclesService.recognizeVehiclePlate(uri);
        if (requestId !== scanRequestRef.current) return;

        if (result.recognized && result.plateNumber) {
          setValue('plateNumber', result.plateNumber, { shouldDirty: true });
          clearErrors('plateNumber');
          autoFilledPlateRef.current = result.plateNumber;
          setScanState({ status: 'success', result });
          setDetectedPlateOpen(true);
        } else {
          setScanState({
            status: 'error',
            message:
              result.message ||
              'No readable plate number was found. Upload another photo and try again.',
          });
        }
      } catch (e) {
        if (requestId !== scanRequestRef.current) return;
        setScanState({
          status: 'error',
          message:
            e instanceof Error
              ? e.message
              : 'Unable to scan the plate number. Upload another photo and try again.',
        });
      }
    })();
  };

  const handleScannerCapture = ({ photoUri, plateNumber, result }: PlateCameraCapture) => {
    scanRequestRef.current += 1;
    clearDetectedPopupTimer();
    setValue('photoUrl', photoUri, { shouldDirty: true });
    setValue('plateNumber', plateNumber, { shouldDirty: true });
    clearErrors('photoUrl');
    clearErrors('plateNumber');
    autoFilledPlateRef.current = plateNumber;
    setScanState({ status: 'success', result });
    setScannerOpen(false);
    // Let the full-screen camera modal dismiss before presenting the result popup.
    detectedPopupTimerRef.current = setTimeout(() => {
      detectedPopupTimerRef.current = null;
      setDetectedPlateOpen(true);
    }, 350);
  };

  const markPlateManuallyEdited = () => {
    autoFilledPlateRef.current = null;
  };

  return {
    scanState,
    scannerOpen,
    setScannerOpen,
    detectedPlateOpen,
    setDetectedPlateOpen,
    isScanning: scanState?.status === 'scanning',
    handlePhotoChange,
    handleScannerCapture,
    markPlateManuallyEdited,
    clearPlateScan,
  };
}
