import { useState } from 'react';
import { Image, Modal, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Check, IdCard, ShieldCheck } from 'lucide-react-native';
import { StyledPressable, StyledView, StyledText } from '@/src/components/ui/core';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Select } from '@/src/components/ui/select';
import { FormField } from '@/src/components/layout/form-field';
import { Screen } from '@/src/components/layout/screen';
import { BottomActionBar } from '@/src/components/layout/bottom-action-bar';
import { ScreenHeader } from '@/src/components/layout/screen-header';
import { ImageUploadField } from '@/src/components/shared/image-upload-field';
import { useAuth } from '@/src/context/AuthContext';

const GENDER_OPTIONS = [
  { label: 'Male', value: 'Male' },
  { label: 'Female', value: 'Female' },
  { label: 'Other', value: 'Other' },
  { label: 'Prefer not to say', value: 'Prefer not to say' },
] as const;

function normalizePhMobileInput(text: string) {
  let digits = text.replace(/\D/g, '');
  if (digits.startsWith('63')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
}

function toLocalPhone(phone?: string) {
  return normalizePhMobileInput(phone ?? '');
}

function formatIdType(value?: string) {
  if (value === 'national_id') return 'National ID';
  if (value === 'drivers_license') return "Driver's License";
  if (value === 'other_valid_id') return 'Other Valid ID';
  return '—';
}

const schema = z.object({
  name: z.string().trim().min(2, 'Name is required.'),
  phone: z
    .string()
    .transform((v) => normalizePhMobileInput(v))
    .refine(
      (v) => /^9\d{9}$/.test(v),
      'Enter a valid PH mobile number (10 digits starting with 9).'
    ),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say'], {
    error: 'Please select a gender.',
  }),
  unit: z.string().optional(),
  profileImageUri: z.string().optional(),
});

type FormData = z.infer<typeof schema>;

type TabId = 'personal' | 'identity';

const VERIFICATION_STATUS: Record<
  NonNullable<ReturnType<typeof verificationStatusOf>>,
  { label: string; description: string; variant: 'success' | 'warning' | 'destructive' | 'outline' }
> = {
  approved: {
    label: 'Verified',
    description: 'Your identity documents have been reviewed and approved.',
    variant: 'success',
  },
  pending: {
    label: 'Pending verification',
    description: 'Your identity documents are still waiting for admin review.',
    variant: 'warning',
  },
  rejected: {
    label: 'Rejected',
    description: 'Your identity verification was rejected.',
    variant: 'destructive',
  },
  suspended: {
    label: 'Suspended',
    description: 'Your verified account has been suspended.',
    variant: 'destructive',
  },
};

function verificationStatusOf(user: ReturnType<typeof useAuth>['user']) {
  return user?.verificationStatus ?? null;
}

export default function PersonalInfoScreen() {
  const { user, updateUser } = useAuth();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabId>('personal');
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const {
    control,
    handleSubmit,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: user?.name ?? '',
      phone: toLocalPhone(user?.phone),
      gender: (user?.gender ?? undefined) as FormData['gender'],
      unit: user?.unit ?? '',
      profileImageUri: user?.avatarUrl ?? '',
    },
  });

  const onSubmit = async (data: FormData) => {
    setSaved(false);
    setSaveError(null);
    try {
      await updateUser({
        name: data.name.trim(),
        phone: `+63${data.phone}`,
        gender: data.gender,
        unit: data.unit?.trim() ?? '',
        profileImageUri: data.profileImageUri ?? '',
      });
      setSaved(true);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Unable to save your changes.');
    }
  };

  const openSaveConfirmation = async () => {
    setSaveError(null);
    const valid = await trigger();
    if (!valid) return;
    setConfirmOpen(true);
  };

  const confirmSave = () => {
    setConfirmOpen(false);
    void handleSubmit(onSubmit)();
  };

  const hasIdentityInfo = Boolean(user?.idType || user?.idFrontImageUrl || user?.idBackImageUrl);
  const statusKey = verificationStatusOf(user);
  const verification = statusKey
    ? VERIFICATION_STATUS[statusKey]
    : {
        label: 'Not submitted',
        description: 'No identity verification record was found for this account.',
        variant: 'outline' as const,
      };

  return (
    <Screen
      scroll
      keyboardShouldPersistTaps="handled"
      footer={
        activeTab === 'personal' ? (
          <BottomActionBar>
            <StyledView className="flex-row justify-between gap-3">
              <Button
                variant="outline"
                className="flex-1"
                onPress={() => router.back()}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                className="flex-1"
                loading={isSubmitting}
                onPress={() => void openSaveConfirmation()}
              >
                Save changes
              </Button>
            </StyledView>
          </BottomActionBar>
        ) : undefined
      }
    >
      <StyledView className="gap-5 px-5 pt-4">
        <ScreenHeader
          title="Personal information"
          subtitle="Your registration details and account profile"
          showBack
        />

        <StyledView className="flex-row rounded-xl border border-border bg-slate-100 p-1">
          <StyledPressable
            onPress={() => setActiveTab('personal')}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === 'personal' }}
            className={`flex-1 items-center justify-center rounded-lg py-2.5 ${
              activeTab === 'personal' ? 'bg-white' : ''
            }`}
          >
            <StyledText
              className={`text-sm font-semibold ${
                activeTab === 'personal' ? 'text-primary' : 'text-muted-foreground'
              }`}
            >
              Personal Info
            </StyledText>
          </StyledPressable>
          <StyledPressable
            onPress={() => setActiveTab('identity')}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === 'identity' }}
            className={`flex-1 items-center justify-center rounded-lg py-2.5 ${
              activeTab === 'identity' ? 'bg-white' : ''
            }`}
          >
            <StyledText
              className={`text-sm font-semibold ${
                activeTab === 'identity' ? 'text-primary' : 'text-muted-foreground'
              }`}
            >
              ID Verification
            </StyledText>
          </StyledPressable>
        </StyledView>

        {activeTab === 'personal' ? (
          <StyledView className="gap-5">
          <Controller
            control={control}
            name="profileImageUri"
            render={({ field: { onChange, value } }) => (
              <ImageUploadField
                label="Profile photo"
                title="Profile photo"
                helperText="This is the photo saved during registration."
                value={value || undefined}
                onChange={(uri) => {
                  setSaved(false);
                  onChange(uri ?? '');
                }}
                variant="avatar"
                aspect={[1, 1]}
                cameraLabel="Take photo"
                galleryLabel="Upload from gallery"
              />
            )}
          />

          <FormField label="Email">
            <Input
              value={user?.email ?? ''}
              editable={false}
              className="bg-muted/30 text-muted-foreground"
            />
          </FormField>

          <FormField label="Full name" error={errors.name?.message}>
            <ControlledInput control={control} name="name" invalid={!!errors.name} />
          </FormField>

          <FormField label="Phone number" error={errors.phone?.message}>
            <Controller
              control={control}
              name="phone"
              render={({ field: { onChange, onBlur, value } }) => (
                <StyledView
                  className={`flex-row items-center rounded-xl border bg-background ${
                    errors.phone ? 'border-destructive' : 'border-input'
                  }`}
                >
                  <StyledView className="h-14 flex-row items-center gap-2 border-r border-border px-4">
                    <StyledText className="text-[20px]">🇵🇭</StyledText>
                    <StyledText className="text-base font-medium text-foreground">+63</StyledText>
                  </StyledView>
                  <StyledView className="flex-1">
                    <Input
                      value={value ?? ''}
                      onChangeText={(text) => onChange(normalizePhMobileInput(text))}
                      onBlur={onBlur}
                      placeholder="912 345 6789"
                      keyboardType="phone-pad"
                      textContentType="telephoneNumber"
                      autoComplete="tel"
                      invalid={!!errors.phone}
                      className="border-0"
                      containerClassName="border-0"
                    />
                  </StyledView>
                </StyledView>
              )}
            />
          </FormField>

          <Controller
            control={control}
            name="gender"
            render={({ field: { onChange, value } }) => (
              <Select
                label="Gender"
                placeholder="Select gender"
                value={value}
                options={[...GENDER_OPTIONS]}
                onChange={onChange}
                error={errors.gender?.message}
              />
            )}
          />

          <FormField label="Unit (optional)" error={errors.unit?.message}>
            <ControlledInput control={control} name="unit" invalid={!!errors.unit} />
          </FormField>

          {saved ? (
            <StyledView className="flex-row items-center justify-center gap-2 rounded-xl border border-success/20 bg-success/10 py-2.5">
              <Check size={16} color="#16a34a" />
              <StyledText className="text-sm font-medium text-foreground">Saved successfully</StyledText>
            </StyledView>
          ) : null}

          {saveError ? (
            <StyledText className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {saveError}
            </StyledText>
          ) : null}
          </StyledView>
        ) : (
          <StyledView className="gap-4">
            <StyledView className="gap-3 rounded-2xl border border-border bg-white p-4">
              <StyledView className="flex-row items-center justify-between gap-3">
                <StyledView className="flex-1 flex-row items-center gap-2.5">
                  <ShieldCheck size={19} color="#087FE8" />
                  <StyledText className="text-base font-semibold text-foreground">
                    Verification status
                  </StyledText>
                </StyledView>
                <Badge variant={verification.variant}>{verification.label}</Badge>
              </StyledView>
              <StyledText className="text-[13px] leading-5 text-muted-foreground">
                {verification.description}
              </StyledText>
              {user?.verificationStatus === 'rejected' && user.rejectionReason ? (
                <StyledText className="rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-[13px] text-destructive">
                  Reason: {user.rejectionReason}
                </StyledText>
              ) : null}
            </StyledView>

            {hasIdentityInfo ? (
              <StyledView className="gap-4 rounded-2xl border border-border bg-white p-4">
                <StyledView className="flex-row items-center gap-3 rounded-xl bg-slate-50 px-3.5 py-3">
                  <IdCard size={19} color="#475569" />
                  <StyledView className="flex-1">
                    <StyledText className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">
                      Valid ID type
                    </StyledText>
                    <StyledText className="mt-0.5 text-[15px] font-semibold text-foreground">
                      {formatIdType(user?.idType)}
                    </StyledText>
                  </StyledView>
                </StyledView>

                <IdentityImage label="Valid ID front" uri={user?.idFrontImageUrl} />
                <IdentityImage label="Valid ID back" uri={user?.idBackImageUrl} />
              </StyledView>
            ) : (
              <StyledView className="rounded-2xl border border-dashed border-border bg-muted/20 px-4 py-5">
                <StyledText className="text-center text-sm leading-5 text-muted-foreground">
                  No identity verification records were found for this account.
                </StyledText>
              </StyledView>
            )}
          </StyledView>
        )}
      </StyledView>

      <Modal
        visible={confirmOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmOpen(false)}
      >
        <StyledView className="flex-1 items-center justify-center bg-black/40 px-5">
          <Pressable
            style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
            onPress={() => setConfirmOpen(false)}
            accessibilityLabel="Close save confirmation"
          />
          <StyledView
            className="w-full max-w-[400px] rounded-2xl border border-border bg-background p-5"
            accessibilityRole="alert"
          >
            <StyledText className="text-xl font-semibold text-foreground">
              Save changes?
            </StyledText>
            <StyledText className="mt-2 text-[15px] leading-6 text-muted-foreground">
              Are you sure you want to update your personal information?
            </StyledText>
            <StyledView className="mt-5 flex-row justify-between gap-3">
              <Button
                variant="outline"
                className="flex-1"
                onPress={() => setConfirmOpen(false)}
              >
                Cancel
              </Button>
              <Button className="flex-1" onPress={confirmSave}>
                Save
              </Button>
            </StyledView>
          </StyledView>
        </StyledView>
      </Modal>
    </Screen>
  );
}

function IdentityImage({ label, uri }: { label: string; uri?: string }) {
  return (
    <StyledView className="gap-2">
      <StyledText className="text-[13px] font-medium text-foreground">{label}</StyledText>
      {uri ? (
        <StyledView className="overflow-hidden rounded-xl border border-border bg-slate-50">
          <Image source={{ uri }} style={{ width: '100%', aspectRatio: 4 / 3 }} resizeMode="cover" />
        </StyledView>
      ) : (
        <StyledView className="items-center justify-center rounded-xl border border-dashed border-border bg-muted/20" style={{ aspectRatio: 4 / 3 }}>
          <StyledText className="text-[13px] text-muted-foreground">No image available</StyledText>
        </StyledView>
      )}
    </StyledView>
  );
}

function ControlledInput({
  control,
  name,
  ...props
}: {
  control: ReturnType<typeof useForm<FormData>>['control'];
  name: keyof FormData;
} & React.ComponentPropsWithoutRef<typeof Input>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { onChange, onBlur, value } }) => (
        <Input onBlur={onBlur} onChangeText={onChange} value={value ?? ''} {...props} />
      )}
    />
  );
}
