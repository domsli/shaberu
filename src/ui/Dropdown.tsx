import { Button, Host, Menu, Picker, Text as SwiftText } from '@expo/ui/swift-ui';
import { pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';

/** A native iOS pop-up menu choosing one of `options`; `value` is shown even if it is not among them. */
export function Dropdown({
  label,
  value,
  options,
  onSelect,
}: {
  label: string;
  value: string;
  options: string[];
  onSelect: (value: string) => void;
}) {
  const all = options.includes(value) ? options : [value, ...options];
  return (
    <Host matchContents={{ vertical: true }} style={{ alignSelf: 'stretch' }}>
      <Picker label={label} selection={value} onSelectionChange={onSelect} modifiers={[pickerStyle('menu')]}>
        {all.map((o) => (
          <SwiftText key={o} modifiers={[tag(o)]}>
            {o}
          </SwiftText>
        ))}
      </Picker>
    </Host>
  );
}

/** A native iOS pop-up menu of actions; picking one calls `onSelect` with it. */
export function ActionMenu({
  label,
  options,
  onSelect,
}: {
  label: string;
  options: string[];
  onSelect: (value: string) => void;
}) {
  return (
    <Host matchContents>
      <Menu label={label} systemImage="plus.circle">
        {options.map((o) => (
          <Button key={o} label={o} onPress={() => onSelect(o)} />
        ))}
      </Menu>
    </Host>
  );
}
