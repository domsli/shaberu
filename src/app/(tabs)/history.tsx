import { Text, View } from 'react-native';
import { common } from '../../ui/theme';

export default function HistoryScreen() {
  return (
    <View style={[common.screen, common.padded]}>
      <Text style={common.muted}>Entries you open will appear here.</Text>
    </View>
  );
}
