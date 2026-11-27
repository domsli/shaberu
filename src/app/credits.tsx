import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, common } from '../ui/theme';

const CREDITS = [
  {
    name: 'JMdict / EDICT',
    by: 'Electronic Dictionaries Research and Development Group (EDRDG)',
    licence: 'Creative Commons Attribution-ShareAlike (CC BY-SA)',
    url: 'https://www.edrdg.org/edrdg/licence.html',
  },
  {
    name: 'Jitendex',
    by: 'Stephen Kraus',
    licence: 'Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0)',
    url: 'https://jitendex.org',
  },
  {
    name: 'Tatoeba example sentences',
    by: 'Tatoeba contributors',
    licence: 'Creative Commons Attribution 2.0 France (CC BY 2.0 FR)',
    url: 'https://tatoeba.org',
  },
  {
    name: 'Deinflection rules',
    by: 'Yomitan Authors',
    licence: 'GNU General Public License v3.0 or later',
    url: 'https://github.com/yomidevs/yomitan',
  },
];

export default function CreditsScreen() {
  return (
    <ScrollView style={common.screen} contentContainerStyle={common.padded}>
      <Text style={common.body}>
        The Bundled Dictionary is Jitendex, which is built from JMdict and includes Tatoeba example sentences. Shaberu
        is free software under the GNU GPL v3.0 or later.
      </Text>
      {CREDITS.map((c) => (
        <View key={c.name} style={styles.credit}>
          <Text style={common.heading}>{c.name}</Text>
          <Text style={common.body}>{c.by}</Text>
          <Text style={common.muted}>{c.licence}</Text>
          <Text style={styles.link} onPress={() => Linking.openURL(c.url)}>
            {c.url}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  credit: { gap: 2, paddingVertical: 8 },
  link: { color: colors.accent, fontSize: 14 },
});
