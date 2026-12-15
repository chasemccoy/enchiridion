import ConfirmDialog from '@app/components/ConfirmDialog.vue';

export type ConfirmOptions = {
  title: string;
  description?: string;
  /** The button that goes ahead. Defaults to "Delete". */
  confirmLabel?: string;
};

/** Ask before something that can't be undone. Resolves true only if the person confirms. */
export default function useConfirm() {
  const dialog = useOverlay().create(ConfirmDialog);

  return async (options: ConfirmOptions): Promise<boolean> =>
    (await dialog.open(options).result) === true;
}
