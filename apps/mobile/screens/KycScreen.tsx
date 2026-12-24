import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as DocumentPicker from 'expo-document-picker';

import { useAuth } from '../src/context/AuthContext';
import {
  submitRunnerKyc,
  uploadRunnerKycDocuments,
  type RunnerKycDocuments,
} from '../src/services/api';
import { getRunnerApplicationPresentation } from '../src/navigation/runnerApplicationState';
import {
  validateRunnerKycDraft,
  type RunnerKycDraft,
} from '../src/navigation/runnerKycValidation';
import type { AppStackParamList } from '../src/navigation/AppStack';

// ─── Types ───────────────────────────────────────────────────────────────────

type Props = NativeStackScreenProps<AppStackParamList, 'Kyc'>;

// ─── Screen ──────────────────────────────────────────────────────────────────

export default function KycScreen({ navigation }: Props) {
  const {
    user,
    runnerApplicationStatus,
    runnerApplicationStatusLoading,
    refreshRunnerApplicationStatus,
  } = useAuth();

  const [form, setForm] = useState<RunnerKycDraft>({
    full_name: '',
    phone: '',
    bvn: '',
    nin: '',
    account_number: '',
    account_name: '',
  });

  const [loading, setLoading] = useState(false);
  const [documents, setDocuments] = useState<RunnerKycDocuments>({});

  // ─── Validation ──────────────────────────────────────────────────────────

  const validationError = useMemo(
    () => validateRunnerKycDraft(form),
    [form]
  );
  const isValid = validationError === null;
  const hasDocuments = Object.values(documents).some(Boolean);

  const pickDocument = async (field: keyof RunnerKycDocuments) => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;

      const document = result.assets[0];
      if (!document) return;
      setDocuments((current) => ({
        ...current,
        [field]: {
          uri: document.uri,
          name: document.name,
          mimeType: document.mimeType,
        },
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to select document.';
      Alert.alert('Document selection failed', message);
    }
  };

  // ─── Submit ──────────────────────────────────────────────────────────────

  const handleSubmit = async () => {
    if (!user?.id) {
      return Alert.alert('Error', 'User not authenticated');
    }
    if (validationError) {
      return Alert.alert('Check your application', validationError);
    }
    if (!hasDocuments) {
      return Alert.alert('Documents required', 'Select at least one KYC document.');
    }

    let applicationSubmitted = false;
    try {
      setLoading(true);

      await submitRunnerKyc({
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        bvn: form.bvn.trim(),
        bank_code: form.nin.trim(),
        account_number: form.account_number.trim(),
        account_name: form.account_name.trim(),
      });
      applicationSubmitted = true;
      await uploadRunnerKycDocuments(documents);
      try {
        await refreshRunnerApplicationStatus();
      } catch (statusError) {
        console.error('Runner application was submitted but status refresh failed:', statusError);
        Alert.alert(
          'Application submitted',
          'Your runner application and documents were submitted, but its latest status could not be loaded.'
        );
        navigation.goBack();
        return;
      }
      Alert.alert(
        'Application submitted',
        'Your runner application and documents are pending admin review.'
      );
      navigation.goBack();

    } catch (err: unknown) {
      if (applicationSubmitted) {
        try {
          await refreshRunnerApplicationStatus();
        } catch {
          Alert.alert(
            'Application saved',
            'Your KYC details were saved, but documents could not be uploaded. Return to Profile and retry the document upload without submitting your details again.'
          );
          navigation.goBack();
          return;
        }
        Alert.alert(
          'Application saved',
          'Your KYC details were saved, but documents could not be uploaded. Return to Profile and retry the document upload without submitting your details again.'
        );
        navigation.goBack();
        return;
      }

      const message = err instanceof Error ? err.message : 'Application submission failed';
      Alert.alert('Application could not be submitted', message);
    } finally {
      setLoading(false);
    }
  };

  if (runnerApplicationStatusLoading || !runnerApplicationStatus) {
    return (
      <View style={s.gate}>
        {runnerApplicationStatusLoading ? (
          <ActivityIndicator color="#22c55e" />
        ) : (
          <>
            <Text style={s.subtitle}>Application status is unavailable. Try again before applying.</Text>
            <TouchableOpacity
              style={s.button}
              onPress={() => {
                void refreshRunnerApplicationStatus().catch((error: unknown) => {
                  const message = error instanceof Error ? error.message : 'Unable to load application status.';
                  Alert.alert('Status unavailable', message);
                });
              }}
            >
              <Text style={s.buttonText}>Retry status check</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    );
  }

  if (runnerApplicationStatus.status !== 'not_applied') {
    const application = getRunnerApplicationPresentation(runnerApplicationStatus);

    if (
      runnerApplicationStatus.status === 'pending' &&
      runnerApplicationStatus.has_documents === false
    ) {
      const handleDocumentRetry = async () => {
        if (!hasDocuments) {
          Alert.alert('Documents required', 'Select at least one document to retry.');
          return;
        }

        try {
          setLoading(true);
          await uploadRunnerKycDocuments(documents);
          try {
            await refreshRunnerApplicationStatus();
            Alert.alert(
              'Documents uploaded',
              'Your documents are attached. The application remains pending admin review.'
            );
            navigation.goBack();
          } catch (statusError) {
            console.error('Documents uploaded but status refresh failed:', statusError);
            Alert.alert(
              'Documents uploaded',
              'Your documents were uploaded, but the latest status could not be loaded. Pull the status again before closing.'
            );
          }
        } catch (error: unknown) {
          const message = error instanceof Error
            ? error.message
            : 'Document upload failed. Please try again.';
          Alert.alert('Upload failed', `${message} You can retry without resubmitting your KYC information.`);
        } finally {
          setLoading(false);
        }
      };

      return (
        <ScrollView style={s.container} showsVerticalScrollIndicator={false}>
          <Text style={s.title}>Resume document upload</Text>
          <Text style={s.subtitle}>
            Your personal KYC information is already saved. Upload at least one supporting document.
          </Text>
          <Section title="Application Documents">
            <DocumentButton
              label="National identity document"
              documentName={documents.nin?.name}
              onPress={() => pickDocument('nin')}
            />
            <DocumentButton
              label="Proof of address"
              documentName={documents.proofOfAddress?.name}
              onPress={() => pickDocument('proofOfAddress')}
            />
            <DocumentButton
              label="Selfie"
              documentName={documents.selfie?.name}
              onPress={() => pickDocument('selfie')}
            />
          </Section>
          <TouchableOpacity
            style={[s.button, (!hasDocuments || loading) && s.disabled]}
            onPress={() => void handleDocumentRetry()}
            disabled={!hasDocuments || loading}
          >
            {loading
              ? <ActivityIndicator color="#fff" />
              : <Text style={s.buttonText}>Upload documents</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={s.button} onPress={() => navigation.goBack()}>
            <Text style={s.buttonText}>Back to Profile</Text>
          </TouchableOpacity>
        </ScrollView>
      );
    }

    return (
      <View style={s.gate}>
        <Text style={s.title}>{application.title}</Text>
        <Text style={s.subtitle}>{application.message}</Text>
        <TouchableOpacity style={s.button} onPress={() => navigation.goBack()}>
          <Text style={s.buttonText}>Back to Profile</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ─── Render ──────────────────────────────────────────────────────────────

  return (
    <ScrollView style={s.container} showsVerticalScrollIndicator={false}>
      <Text style={s.title}>Runner Application</Text>
      <Text style={s.subtitle}>Your runner access starts after admin approval.</Text>

      <Section title="Personal Information">
        <Input
          label="Full Name"
          value={form.full_name}
          onChange={(v) => setForm(prev => ({ ...prev, full_name: v }))}
        />
        <Input
          label="Phone Number"
          value={form.phone}
          onChange={(v) => setForm(prev => ({ ...prev, phone: v }))}
          keyboardType="phone-pad"
        />
      </Section>

      <Section title="Identity Verification">
        <Input
          label="BVN (11 digits)"
          value={form.bvn}
          onChange={(v) => setForm(prev => ({ ...prev, bvn: v.replace(/\D/g, '').slice(0, 11) }))}
          keyboardType="numeric"
        />
        <Input
          label="NIN (11 digits)"
          value={form.nin}
          onChange={(v) => setForm(prev => ({ ...prev, nin: v.replace(/\D/g, '').slice(0, 11) }))}
          keyboardType="numeric"
        />
      </Section>

      <Section title="Bank and Account Details">
        <Input
          label="Account Number"
          value={form.account_number}
          onChange={(v) => setForm(prev => ({ ...prev, account_number: v.replace(/\D/g, '').slice(0, 10) }))}
          keyboardType="numeric"
        />
        <Input
          label="Account Holder Name"
          value={form.account_name}
          onChange={(v) => setForm(prev => ({ ...prev, account_name: v }))}
        />
      </Section>

      <Section title="Application Documents">
        <DocumentButton
          label="National identity document"
          documentName={documents.nin?.name}
          onPress={() => pickDocument('nin')}
        />
        <DocumentButton
          label="Proof of address"
          documentName={documents.proofOfAddress?.name}
          onPress={() => pickDocument('proofOfAddress')}
        />
        <DocumentButton
          label="Selfie"
          documentName={documents.selfie?.name}
          onPress={() => pickDocument('selfie')}
        />
      </Section>

      <TouchableOpacity
        style={[s.button, (!isValid || !hasDocuments || loading) && s.disabled]}
        onPress={handleSubmit}
        disabled={!isValid || !hasDocuments || loading}
      >
        {loading
          ? <ActivityIndicator color="#fff" />
          : <Text style={s.buttonText}>Submit for admin review</Text>}
      </TouchableOpacity>
    </ScrollView>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

interface InputProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  keyboardType?: 'default' | 'numeric' | 'phone-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
}

function Input({
  label,
  value,
  onChange,
  keyboardType = 'default',
  autoCapitalize = 'sentences',
}: InputProps) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        style={s.input}
        placeholderTextColor="#475569"
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
      />
    </View>
  );
}

function DocumentButton({
  label,
  documentName,
  onPress,
}: {
  label: string;
  documentName?: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={s.documentButton} onPress={onPress}>
      <Text style={s.documentLabel}>{label}</Text>
      <Text style={s.documentName}>{documentName ?? 'Choose a file'}</Text>
    </TouchableOpacity>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617', padding: 20 },
  gate: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: '#020617',
    padding: 20,
  },
  title: { color: 'white', fontSize: 26, fontWeight: '700' },
  subtitle: { color: '#94a3b8', marginBottom: 20 },
  section: { marginBottom: 20 },
  sectionTitle: { color: '#64748b', marginBottom: 10, fontWeight: '600' },
  documentButton: {
    backgroundColor: '#0f172a',
    padding: 14,
    borderRadius: 10,
    marginBottom: 10,
  },
  documentLabel: { color: '#94a3b8', marginBottom: 5, fontSize: 12 },
  documentName: { color: 'white' },
  field: { marginBottom: 12 },
  label: { color: '#94a3b8', marginBottom: 4, fontSize: 12 },
  input: {
    backgroundColor: '#0f172a',
    color: 'white',
    padding: 14,
    borderRadius: 10,
    marginBottom: 10,
  },
  button: {
    backgroundColor: '#22c55e',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 40,
  },
  disabled: { opacity: 0.5 },
  buttonText: { color: 'white', fontWeight: '700' },
});
