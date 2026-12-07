import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, Text, View } from 'react-native';
import { C, R, S, T } from '@/lib/theme';
import { Button, Input } from './ui';

/** Asks for a reason (to reject or void an entry); Android has no text prompt dialog. */
export function ReasonModal({ visible, title, action, danger, onCancel, onSubmit }: {
  visible: boolean; title: string; action: string; danger?: boolean; onCancel: () => void; onSubmit: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = reason.trim().length >= 3;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'center', padding: S.xl, backgroundColor: 'rgba(15,23,42,0.5)' }}>
        <Pressable style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} onPress={onCancel} />
        <View style={{ backgroundColor: C.surface, borderRadius: R.xl, padding: S.xl }}>
          <Text style={[T.h2, { color: C.ink, marginBottom: S.md }]}>{title}</Text>
          <Input value={reason} onChangeText={setReason} placeholder="Reason (required)" multiline autoFocus />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: S.lg }}>
            <Button title="Cancel" kind="secondary" onPress={onCancel} style={{ flex: 1 }} />
            <Button title={action} kind={danger ? 'danger' : 'primary'} disabled={!ok} busy={busy} style={{ flex: 1 }}
              onPress={async () => { setBusy(true); try { await onSubmit(reason.trim()); setReason(''); } finally { setBusy(false); } }} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
