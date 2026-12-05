import { useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { Image, Platform, StyleSheet } from 'react-native';
import { errorMessage, processReceipt, type ReceiptFile } from '@/api';
import { useSession } from '@/auth';
import { Body, Button, Card, Chip, Notice, Page, SectionTitle, color } from '@/ui';

const MAX_BYTES = 10 * 1024 * 1024;
const mimeTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

export default function Upload() {
  const session = useSession();
  const router = useRouter();
  const [selected, setSelected] = useState<ReceiptFile>();
  const [picking, setPicking] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof processReceipt>>>();
  const [error, setError] = useState('');
  const disabled = picking || processing;

  function accept(file: ReceiptFile) {
    if (file.size && file.size > MAX_BYTES) { setError('Choose a file under 10 MiB.'); return; }
    if (!mimeTypes.includes(file.type)) { setError('Use a JPEG, PNG, WebP, or PDF.'); return; }
    setSelected(file);
    setResult(undefined);
  }

  async function pick(kind: 'camera' | 'gallery' | 'file') {
    setPicking(true);
    setError('');
    try {
      if (kind === 'file') {
        const response = await DocumentPicker.getDocumentAsync({ type: mimeTypes, copyToCacheDirectory: true });
        if (response.canceled) return;
        const asset = response.assets[0];
        accept({ uri: asset.uri, name: asset.name, type: asset.mimeType || fromName(asset.name), size: asset.size, file: asset.file });
      } else {
        if (kind === 'camera' && Platform.OS !== 'web' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
          setError('Allow camera access in Settings, or choose a photo from your library.');
          return;
        }
        const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.85 };
        const response = await (kind === 'camera' ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
        if (response.canceled) return;
        const asset = response.assets[0];
        const type = asset.mimeType || fromName(asset.fileName || asset.uri) || 'image/jpeg';
        accept({ uri: asset.uri, name: asset.fileName || `receipt.${type.split('/')[1] || 'jpg'}`, type, size: asset.fileSize, file: asset.file });
      }
    } catch { setError('Could not open that picker. Try choosing a file instead.'); }
    finally { setPicking(false); }
  }

  async function submit() {
    if (session.state !== 'client' || !selected || disabled || result) return;
    setProcessing(true);
    setError('');
    try { setResult(await processReceipt(session.user, selected)); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setProcessing(false); }
  }

  return <Page label="INSIGHT / Capture" title="Upload a receipt"
    subtitle="Take a clear photo or upload an invoice. We’ll extract the fields, then you review them.">
    <Card><SectionTitle>Choose a source</SectionTitle>
      <Button label="Take a photo" onPress={() => void pick('camera')} disabled={disabled} />
      <Button label="Choose from gallery" onPress={() => void pick('gallery')} disabled={disabled} variant="secondary" />
      <Button label="Browse for PDF or image" onPress={() => void pick('file')} disabled={disabled} variant="secondary" />
      <Body>JPEG, PNG, WebP, or a PDF up to 4 pages. Maximum 10 MiB.</Body>
    </Card>
    {error ? <Notice tone="error">{error}</Notice> : null}
    {selected ? <Card>
      <SectionTitle>{selected.name}</SectionTitle>
      {selected.type.startsWith('image/') ? <Image source={{ uri: selected.uri }} resizeMode="contain" style={styles.preview}
        accessibilityLabel="Selected receipt preview" /> : <Chip label="PDF invoice" tone="info" />}
      {result ? <>
        <Notice tone={result.document.processingStatus === 'failed' ? 'warning' : 'success'}>
          {result.document.processingStatus === 'failed' ? 'The receipt needs manual entry. Your draft is ready.' : 'Receipt captured. Your draft is ready to review.'}
        </Notice>
        {result.warnings.map(warning => <Notice key={warning} tone="warning">{warning}</Notice>)}
        <Button label="Open for review" onPress={() => router.push({ pathname: '/entry/[id]', params: { id: result.transactions[0].id } })} />
      </> : <Button label={processing ? 'Extracting receipt fields…' : 'Process receipt'} busy={processing} onPress={() => void submit()} />}
    </Card> : null}
  </Page>;
}

function fromName(name: string) {
  const extension = name.toLowerCase().split('.').pop();
  return ({ pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as Record<string, string>)[extension ?? ''] || '';
}

const styles = StyleSheet.create({ preview: { width: '100%', height: 200, borderRadius: 12, backgroundColor: color.paper } });
