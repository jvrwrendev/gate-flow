import { useMemo, useState } from 'react';
import { Image } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CheckCircle2, ChevronLeft, Eye, EyeOff, UserPlus } from 'lucide-react-native';
import { StyledPressable, StyledText, StyledView } from '@/src/components/ui/core';
import { Button } from '@/src/components/ui/button';
import { H1, Muted } from '@/src/components/ui/typography';
import { Input } from '@/src/components/ui/input';
import { Select } from '@/src/components/ui/select';
import { Label } from '@/src/components/ui/label';
import { FormField } from '@/src/components/layout/form-field';
import { Screen } from '@/src/components/layout/screen';
import { ImageUploadField } from '@/src/components/shared/image-upload-field';
import { TopToast } from '@/src/components/shared/top-toast';
import { useAuth } from '@/src/context/AuthContext';
import { registerSchema, type RegisterSchema } from '@/src/lib/schemas';

const genderOptions = [
  { label: 'Male', value: 'Male' },
  { label: 'Female', value: 'Female' },
  { label: 'Other', value: 'Other' },
  { label: 'Prefer not to say', value: 'Prefer not to say' },
];

const idTypeOptions = [
  { label: 'National ID', value: 'national_id' },
  { label: "Driver's License", value: 'drivers_license' },
  { label: 'Other Valid ID', value: 'other_valid_id' },
];

const STEPS = [
  { id: 1, title: 'Personal information' },
  { id: 2, title: 'Identity verification' },
  { id: 3, title: 'Account security' },
  { id: 4, title: 'Review' },
] as const;

type StepId = 1 | 2 | 3 | 4;

function formatIdType(value?: string) {
  if (value === 'national_id') return 'National ID';
  if (value === 'drivers_license') return "Driver's License";
  if (value === 'other_valid_id') return 'Other Valid ID';
  return '—';
}

export default function RegisterScreen() {
  const { register, isLoading } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [step, setStep] = useState<StepId>(1);

  const {
    control,
    handleSubmit,
    trigger,
    getValues,
    formState: { errors },
  } = useForm<RegisterSchema>({
    resolver: zodResolver(registerSchema),
    mode: 'onTouched',
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      gender: undefined as any,
      idType: undefined as any,
      profileImageUri: '',
      idImageUri: '',
      idBackImageUri: '',
      password: '',
      confirmPassword: '',
    },
  });

  const values = getValues();

  const canGoNext = async () => {
    if (step === 1) return trigger(['name', 'email', 'phone', 'gender']);
    if (step === 2) return trigger(['profileImageUri', 'idType', 'idImageUri', 'idBackImageUri']);
    if (step === 3) return trigger(['password', 'confirmPassword']);
    return trigger(['name', 'email', 'phone', 'gender', 'profileImageUri', 'idType', 'idImageUri', 'idBackImageUri', 'password', 'confirmPassword']);
  };

  const goNext = async () => {
    setError(null);
    const ok = await canGoNext();
    if (!ok) return;
    if (step < 4) setStep((s) => (s + 1) as StepId);
  };

  const goBack = () => {
    setError(null);
    if (step > 1) setStep((s) => (s - 1) as StepId);
    else router.back();
  };

  const onSubmit = async (data: RegisterSchema) => {
    setError(null);
    setSuccess(null);
    setSuccessToast(false);
    try {
      const result = await register({ ...data, phone: `+63${data.phone}` });
      if (result.status === 'pending_review') {
        setSuccess(result.message);
        setSuccessToast(true);
        return;
      }
      setSuccessToast(true);
      router.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Registration failed');
    }
  };

  const summary = useMemo(() => {
    if (step !== 4) return null;
    const v = getValues();
    return {
      name: v.name || '—',
      email: v.email || '—',
      phone: v.phone ? `+63 ${v.phone}` : '—',
      gender: v.gender || '—',
      idType: formatIdType(v.idType),
      profileImageUri: v.profileImageUri || '',
      idImageUri: v.idImageUri || '',
      idBackImageUri: v.idBackImageUri || '',
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  return (
    <Screen
      scroll
      className="bg-background"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ flexGrow: 1, paddingTop: 20, paddingBottom: 40 }}
      toast={
        <TopToast
          visible={successToast}
          title="Registered successfully"
          message={success ?? 'Your account has been submitted for review.'}
          onDismiss={() => setSuccessToast(false)}
        />
      }
    >
      <StyledView className="w-full max-w-[480px] flex-1 self-center px-6">
        <StyledPressable
          onPress={goBack}
          className="mb-6 h-11 min-w-11 flex-row items-center gap-1.5 self-start pr-2"
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={8}
        >
          <ChevronLeft size={24} color="#087FE8" />
          <StyledText className="text-base font-semibold text-foreground">{step === 1 ? 'Back' : 'Previous'}</StyledText>
        </StyledPressable>

        <StyledView className="items-center">
          <StyledView className="mb-5 h-16 w-16 items-center justify-center rounded-2xl bg-accent">
            <UserPlus size={30} color="#087FE8" />
          </StyledView>
          <H1 className="text-center text-[30px] leading-tight">Create account</H1>
          <Muted className="mt-2 text-center text-base leading-6">
            Register for gate access. Your account will be reviewed by an administrator before you can sign in.
          </Muted>
        </StyledView>

        <StyledView className="mt-8">
          <StepIndicator current={step} />
        </StyledView>

        <StyledView className="mt-8 gap-6">
          {error ? (
            <StyledView className="flex-row items-start gap-3 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3.5">
              <AlertCircle size={20} color="#dc2626" style={{ marginTop: 1 }} />
              <StyledText className="flex-1 text-[15px] leading-6 text-foreground">{error}</StyledText>
            </StyledView>
          ) : null}

          {success ? (
            <StyledView className="gap-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4">
              <StyledView className="flex-row items-start gap-3">
                <CheckCircle2 size={20} color="#059669" style={{ marginTop: 1 }} />
                <StyledView className="flex-1">
                  <StyledText className="text-base font-semibold text-foreground">Registration submitted</StyledText>
                  <StyledText className="mt-1 text-[15px] leading-6 text-muted-foreground">{success}</StyledText>
                </StyledView>
              </StyledView>
              <Button variant="outline" onPress={() => router.replace('/login')}>
                Go to sign in
              </Button>
            </StyledView>
          ) : null}

          {!success && step === 1 ? (
            <StyledView className="gap-5">
              <StyledView className="gap-1">
                <StyledText className="text-lg font-semibold text-foreground">Personal information</StyledText>
                <StyledText className="text-[15px] leading-6 text-muted-foreground">Provide your details for account verification.</StyledText>
              </StyledView>

              <FormField label="Full name" error={errors.name?.message}>
                <Controller
                  control={control}
                  name="name"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <Input value={value ?? ''} onChangeText={onChange} onBlur={onBlur} placeholder="Juan Dela Cruz" invalid={!!errors.name} />
                  )}
                />
              </FormField>

              <FormField label="Email address" error={errors.email?.message}>
                <Controller
                  control={control}
                  name="email"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <Input
                      value={value ?? ''}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      placeholder="name@example.com"
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="email-address"
                      textContentType="emailAddress"
                      autoComplete="email"
                      invalid={!!errors.email}
                    />
                  )}
                />
              </FormField>

              <StyledView className="gap-2">
                <Label>Phone number</Label>
                <Controller
                  control={control}
                  name="phone"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <StyledView className={`flex-row items-center rounded-xl border bg-background ${errors.phone ? 'border-destructive' : 'border-input'}`}>
                      <StyledView className="h-14 flex-row items-center gap-2 border-r border-border px-4">
                        <StyledText className="text-[20px]">🇵🇭</StyledText>
                        <StyledText className="text-base font-medium text-foreground">+63</StyledText>
                      </StyledView>
                      <StyledView className="flex-1">
                        <Input
                          value={value ?? ''}
                          onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, 10))}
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
                {errors.phone?.message ? <StyledText className="text-[13px] text-destructive">{errors.phone.message}</StyledText> : null}
              </StyledView>

              <Controller
                control={control}
                name="gender"
                render={({ field: { onChange, value } }) => (
                  <Select
                    label="Gender"
                    placeholder="Select gender"
                    value={value}
                    options={genderOptions}
                    onChange={onChange}
                    error={errors.gender?.message}
                  />
                )}
              />
            </StyledView>
          ) : null}

          {!success && step === 2 ? (
            <StyledView className="gap-6">
              <StyledView className="gap-1">
                <StyledText className="text-lg font-semibold text-foreground">Identity verification</StyledText>
                <StyledText className="text-[15px] leading-6 text-muted-foreground">Upload a profile photo and a valid government ID for admin review.</StyledText>
              </StyledView>

              <Controller
                control={control}
                name="profileImageUri"
                render={({ field: { onChange, value } }) => (
                  <ImageUploadField
                    label="Profile photo"
                    title="Profile photo"
                    helperText="Use a clear photo of your face."
                    value={value || undefined}
                    onChange={(uri) => onChange(uri ?? '')}
                    error={errors.profileImageUri?.message}
                    aspect={[1, 1]}
                    variant="avatar"
                    cameraLabel="Take photo"
                    galleryLabel="Upload from gallery"
                  />
                )}
              />

              <Controller
                control={control}
                name="idType"
                render={({ field: { onChange, value } }) => (
                  <Select
                    label="Valid ID type"
                    placeholder="Select ID type"
                    value={value}
                    options={idTypeOptions}
                    onChange={onChange}
                    error={errors.idType?.message}
                  />
                )}
              />

              <Controller
                control={control}
                name="idImageUri"
                render={({ field: { onChange, value } }) => (
                  <ImageUploadField
                    label="Valid ID front photo"
                    title="Upload front of valid ID"
                    helperText="Upload a clear photo of the front of your selected ID."
                    value={value || undefined}
                    onChange={(uri) => onChange(uri ?? '')}
                    error={errors.idImageUri?.message}
                    aspect={[4, 3]}
                    cameraLabel="Take photo"
                    galleryLabel="Upload from gallery"
                  />
                )}
              />

              <Controller
                control={control}
                name="idBackImageUri"
                render={({ field: { onChange, value } }) => (
                  <ImageUploadField
                    label="Valid ID back photo"
                    title="Upload back of valid ID"
                    helperText="Upload a clear photo of the back of your selected ID."
                    value={value || undefined}
                    onChange={(uri) => onChange(uri ?? '')}
                    error={errors.idBackImageUri?.message}
                    aspect={[4, 3]}
                    cameraLabel="Take photo"
                    galleryLabel="Upload from gallery"
                  />
                )}
              />
            </StyledView>
          ) : null}

          {!success && step === 3 ? (
            <StyledView className="gap-5">
              <StyledView className="gap-1">
                <StyledText className="text-lg font-semibold text-foreground">Account security</StyledText>
                <StyledText className="text-[15px] leading-6 text-muted-foreground">Create a password for your account.</StyledText>
              </StyledView>

              <FormField label="Password" error={errors.password?.message}>
                <Controller
                  control={control}
                  name="password"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <StyledView className="relative justify-center">
                      <Input
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        placeholder="Create a password"
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                        textContentType="newPassword"
                        invalid={!!errors.password}
                        className="pr-14"
                      />
                      <StyledPressable
                        onPress={() => setShowPassword((v) => !v)}
                        accessibilityRole="button"
                        accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                        hitSlop={8}
                        className="absolute right-0 h-14 w-14 items-center justify-center"
                      >
                        {showPassword ? <EyeOff size={20} color="#64748B" /> : <Eye size={20} color="#64748B" />}
                      </StyledPressable>
                    </StyledView>
                  )}
                />
              </FormField>

              <FormField label="Confirm password" error={errors.confirmPassword?.message}>
                <Controller
                  control={control}
                  name="confirmPassword"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <StyledView className="relative justify-center">
                      <Input
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        placeholder="Re-enter your password"
                        secureTextEntry={!showConfirmPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                        textContentType="newPassword"
                        invalid={!!errors.confirmPassword}
                        className="pr-14"
                      />
                      <StyledPressable
                        onPress={() => setShowConfirmPassword((v) => !v)}
                        accessibilityRole="button"
                        accessibilityLabel={showConfirmPassword ? 'Hide password' : 'Show password'}
                        hitSlop={8}
                        className="absolute right-0 h-14 w-14 items-center justify-center"
                      >
                        {showConfirmPassword ? <EyeOff size={20} color="#64748B" /> : <Eye size={20} color="#64748B" />}
                      </StyledPressable>
                    </StyledView>
                  )}
                />
              </FormField>
            </StyledView>
          ) : null}

          {!success && step === 4 && summary ? (
            <StyledView className="gap-5">
              <StyledView className="gap-1">
                <StyledText className="text-lg font-semibold text-foreground">Review details</StyledText>
                <StyledText className="text-[15px] leading-6 text-muted-foreground">
                  Check your information before submitting your account for admin approval.
                </StyledText>
              </StyledView>

              <StyledView className="items-center gap-3 py-2">
                {summary.profileImageUri ? (
                  <Image source={{ uri: summary.profileImageUri }} style={{ width: 96, height: 96, borderRadius: 48 }} />
                ) : (
                  <StyledView className="h-24 w-24 items-center justify-center rounded-full bg-muted/40">
                    <StyledText className="text-sm text-muted-foreground">No photo</StyledText>
                  </StyledView>
                )}
                <StyledView className="items-center">
                  <StyledText className="text-lg font-semibold text-foreground">{summary.name}</StyledText>
                  <StyledText className="text-[15px] text-muted-foreground">{summary.email}</StyledText>
                </StyledView>
              </StyledView>

              <SummaryRow label="Full name" value={summary.name} />
              <SummaryRow label="Email address" value={summary.email} />
              <SummaryRow label="Phone number" value={summary.phone} />
              <SummaryRow label="Gender" value={summary.gender} />
              <SummaryRow label="Valid ID type" value={summary.idType} />

              <StyledView className="gap-2">
                <StyledText className="text-[14px] font-medium text-muted-foreground">Valid ID front photo</StyledText>
                {summary.idImageUri ? (
                  <Image source={{ uri: summary.idImageUri }} style={{ width: '100%', height: 190, borderRadius: 12 }} resizeMode="cover" />
                ) : (
                  <StyledText className="text-[15px] text-foreground">—</StyledText>
                )}
              </StyledView>

              <StyledView className="gap-2">
                <StyledText className="text-[14px] font-medium text-muted-foreground">Valid ID back photo</StyledText>
                {summary.idBackImageUri ? (
                  <Image source={{ uri: summary.idBackImageUri }} style={{ width: '100%', height: 190, borderRadius: 12 }} resizeMode="cover" />
                ) : (
                  <StyledText className="text-[15px] text-foreground">—</StyledText>
                )}
              </StyledView>

              <StyledView className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                <StyledText className="text-[14px] leading-5 text-amber-800">
                  By submitting, your account request will be sent for System Admin or Super Admin review. You can sign in after approval.
                </StyledText>
              </StyledView>
            </StyledView>
          ) : null}

          {!success ? (
            <StyledView className="flex-row items-center justify-between gap-3 pt-2">
              <Button variant="outline" size="lg" onPress={goBack} className="flex-1">
                Back
              </Button>

              {step < 4 ? (
                <Button size="lg" onPress={() => void goNext()} className="flex-1">
                  Continue
                </Button>
              ) : (
                <Button size="lg" loading={isLoading} disabled={isLoading} onPress={() => handleSubmit(onSubmit)()} className="flex-1">
                  Submit registration
                </Button>
              )}
            </StyledView>
          ) : null}

          <StyledView className="flex-row items-center justify-center gap-1.5 pt-1">
            <Muted className="text-[15px]">Already have an account?</Muted>
            <Link href="/login" asChild>
              <StyledPressable accessibilityRole="link" hitSlop={6} className="min-h-11 justify-center px-1">
                <StyledText className="text-[15px] font-semibold text-primary">Sign in</StyledText>
              </StyledPressable>
            </Link>
          </StyledView>
        </StyledView>
      </StyledView>
    </Screen>
  );
}

function StepIndicator({ current }: { current: StepId }) {
  return (
    <StyledView className="flex-row">
      {STEPS.map((s, index) => {
        const active = current === s.id;
        const done = current > s.id;
        return (
          <StyledView key={s.id} className="flex-1 items-center gap-1.5">
            <StyledView className="w-full flex-row items-center">
              <StyledView
                className={`h-[2px] flex-1 ${
                  index === 0 ? 'bg-transparent' : done || active ? 'bg-primary' : 'bg-border'
                }`}
              />
              <StyledView
                className={`h-8 w-8 items-center justify-center rounded-full border ${
                  active || done ? 'border-primary bg-primary' : 'border-border bg-background'
                }`}
              >
                <StyledText
                  className={`text-[13px] font-semibold ${
                    active || done ? 'text-primary-foreground' : 'text-muted-foreground'
                  }`}
                >
                  {s.id}
                </StyledText>
              </StyledView>
              <StyledView
                className={`h-[2px] flex-1 ${
                  index === STEPS.length - 1 ? 'bg-transparent' : done ? 'bg-primary' : 'bg-border'
                }`}
              />
            </StyledView>
            <StyledText
              className={`text-center text-[11px] ${
                active ? 'font-semibold text-foreground' : 'text-muted-foreground'
              }`}
            >
              {s.title}
            </StyledText>
          </StyledView>
        );
      })}
    </StyledView>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <StyledView className="gap-1 border-b border-border/60 pb-3">
      <StyledText className="text-[14px] font-medium text-muted-foreground">{label}</StyledText>
      <StyledText className="text-base text-foreground">{value}</StyledText>
    </StyledView>
  );
}
