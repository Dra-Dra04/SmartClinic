import React from 'react';
import { TextInput, type TextInputProps } from 'react-native';
import { useMobileApp } from '../context/MobileAppContext';

export function SessionTextInput(props: TextInputProps) {
  const { recordActivity } = useMobileApp();
  return <TextInput {...props} onChangeText={value => {
    recordActivity();
    props.onChangeText?.(value);
  }} />;
}
