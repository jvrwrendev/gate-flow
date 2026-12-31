import { useState } from 'react';
import { Alert, Image, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Camera, ImageIcon, Trash2, Upload } from 'lucide-react-native';
import { StyledView, StyledText, StyledPressable } from '@/src/components/ui/core';
import { Button } from '@/src/components/ui/button';
import { cn } from '@/src/lib/utils';

interface ImageUploadFieldProps {
  label?: string;
  value?: string;
  onChange: (uri: string | undefined) => void;
  error?: string;
  helperText?: string;
  className?: string;
  title?: string;
  cameraLabel?: string;
  galleryLabel?: string;
  removeLabel?: string;
  aspect?: [number, number];
  variant?: 'default' | 'avatar';
  /** Optional custom camera flow (e.g. the real-time plate scanner). */
  onTakePhoto?: () => void;
}

const ALLOWED_EXTENSIONS = ['jpg', 'jpeg', 'png'];
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/jpg'];

function isAllowedImage(asset: ImagePicker.ImagePickerAsset) {
  const mimeOk = !asset.mimeType || ALLOWED_MIME_TYPES.includes(asset.mimeType.toLowerCase());
  const name = asset.fileName || asset.uri || '';
  const ext = name.split('?')[0].split('.').pop()?.toLowerCase();
  const extOk = !ext || ALLOWED_EXTENSIONS.includes(ext);
  if (asset.mimeType || asset.fileName) return mimeOk && extOk;
  return true;
}

export function ImageUploadField({
  label,
  value,
  onChange,
  error,
  helperText,
  className,
  title = 'Upload image',
  cameraLabel = 'Take photo',
  galleryLabel = 'Upload from gallery',
  removeLabel = 'Remove',
  aspect = [4, 3],
  variant = 'default',
  onTakePhoto,
}: ImageUploadFieldProps) {
  const [busy, setBusy] = useState(false);

  const openCamera = () => {
    if (onTakePhoto) {
      onTakePhoto();
      return;
    }
    void handlePick('camera');
  };

  const handlePick = async (source: 'library' | 'camera') => {
    setBusy(true);
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Camera permission needed', 'Please allow camera access to capture an image.');
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Photo permission needed', 'Please allow photo library access to upload an image.');
          return;
        }
      }

      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.8,
        aspect,
      };

      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      if (!isAllowedImage(asset)) {
        Alert.alert('Unsupported format', 'Please select a JPG, JPEG, or PNG image.');
        return;
      }
      onChange(asset.uri);
    } catch {
      Alert.alert('Upload failed', 'Unable to select image. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (variant === 'avatar') {
    return (
      <StyledView className={cn('gap-3', className)}>
        {label ? <StyledText className="text-[15px] font-medium text-foreground">{label}</StyledText> : null}

        <StyledView className="items-center gap-4">
          <StyledView className="relative">
            {value ? (
              <Image
                source={{ uri: value }}
                style={{ width: 132, height: 132, borderRadius: 66 }}
                resizeMode="cover"
              />
            ) : (
              <StyledView className="h-[132px] w-[132px] items-center justify-center rounded-full border border-border bg-muted/30">
                <ImageIcon size={34} color="#64748B" />
              </StyledView>
            )}
          </StyledView>

          <StyledView className="w-full gap-2">
            <StyledText className="text-center text-[15px] font-medium text-foreground">{title}</StyledText>
            {helperText ? (
              <StyledText className="text-center text-[14px] leading-5 text-muted-foreground">{helperText}</StyledText>
            ) : null}
            <StyledView className="mt-1 flex-row gap-3">
              <Button variant="outline" className="flex-1" onPress={openCamera} disabled={busy}>
                <Camera size={18} color="#0B2348" />
                <StyledText className="ml-2 text-[15px] font-medium text-foreground">{cameraLabel}</StyledText>
              </Button>
              <Button variant="outline" className="flex-1" onPress={() => handlePick('library')} disabled={busy}>
                <Upload size={18} color="#0B2348" />
                <StyledText className="ml-2 text-[15px] font-medium text-foreground">{galleryLabel}</StyledText>
              </Button>
            </StyledView>
            {value ? (
              <StyledPressable
                onPress={() => onChange(undefined)}
                disabled={busy}
                className="items-center justify-center py-2"
                accessibilityRole="button"
              >
                <StyledText className="text-[15px] font-medium text-destructive">{removeLabel}</StyledText>
              </StyledPressable>
            ) : null}
          </StyledView>
        </StyledView>

        {error ? <StyledText className="text-[13px] text-destructive">{error}</StyledText> : null}
      </StyledView>
    );
  }

  return (
    <StyledView className={cn('gap-2', className)}>
      {label ? <StyledText className="text-[15px] font-medium text-foreground">{label}</StyledText> : null}

      {value ? (
        <StyledView className="overflow-hidden rounded-xl border border-border bg-muted/20">
          <Image source={{ uri: value }} style={{ width: '100%', height: 190 }} resizeMode="cover" />
          <StyledView className="flex-row gap-2 border-t border-border p-3">
            <Button variant="outline" size="sm" className="flex-1 px-2" onPress={openCamera} disabled={busy}>
              <Camera size={16} color="#0B2348" />
              <StyledText className="ml-1.5 text-[14px] font-medium text-foreground">
                {onTakePhoto ? 'Retake' : 'Replace'}
              </StyledText>
            </Button>
            <Button variant="outline" size="sm" className="flex-1 px-2" onPress={() => handlePick('library')} disabled={busy}>
              <Upload size={16} color="#0B2348" />
              <StyledText className="ml-1.5 text-[14px] font-medium text-foreground">Upload</StyledText>
            </Button>
            <Button variant="outline" size="sm" className="flex-1 px-2" onPress={() => onChange(undefined)} disabled={busy}>
              <Trash2 size={16} color="#dc2626" />
              <StyledText className="ml-1.5 text-[14px] font-medium text-destructive">Remove</StyledText>
            </Button>
          </StyledView>
        </StyledView>
      ) : (
        <StyledView className="rounded-xl border border-dashed border-input bg-transparent px-4 py-5">
          <StyledView className="items-center gap-2">
            <StyledView className="h-12 w-12 items-center justify-center rounded-full bg-accent">
              <ImageIcon size={22} color="#087FE8" />
            </StyledView>
            <StyledText className="text-base font-medium text-foreground">{title}</StyledText>
            <StyledText className="text-center text-[14px] leading-5 text-muted-foreground">
              JPG, JPEG, or PNG. You can choose from gallery or take a photo.
            </StyledText>
          </StyledView>
          <StyledView className={cn('mt-4 gap-3', Platform.OS === 'web' ? '' : 'flex-row')}>
            <Button variant="outline" className="flex-1" onPress={openCamera} disabled={busy}>
              <Camera size={18} color="#0B2348" />
              <StyledText className="ml-2 text-[15px] font-medium text-foreground">{cameraLabel}</StyledText>
            </Button>
            <Button variant="outline" className="flex-1" onPress={() => handlePick('library')} disabled={busy}>
              <Upload size={18} color="#0B2348" />
              <StyledText className="ml-2 text-[15px] font-medium text-foreground">{galleryLabel}</StyledText>
            </Button>
          </StyledView>
        </StyledView>
      )}

      {error ? <StyledText className="text-[13px] text-destructive">{error}</StyledText> : null}
      {!error && helperText ? <StyledText className="text-[14px] text-muted-foreground">{helperText}</StyledText> : null}
    </StyledView>
  );
}
