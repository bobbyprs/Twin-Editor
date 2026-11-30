import { type ApplicationRef, createComponent, type EnvironmentInjector, type Type } from "@angular/core";
import type { BlockData, BlockDefinition, EditorInstance } from "@nemotron/core";

/** Inputs an Angular block component may declare (all optional). */
export interface AngularBlockInputs<T extends BlockData> {
  data: Readonly<T>;
  blockId: string;
  editable: boolean;
  update: (next: Partial<T> | ((prev: Readonly<T>) => T)) => void;
  remove: () => void;
  editor: EditorInstance;
}

/**
 * Adapt an Angular standalone component into a framework-agnostic block.
 *
 *   const appRef = inject(ApplicationRef);
 *   registerBlock(editor, angularBlock({ name: "jira-card", component: JiraCardComponent,
 *     defaultData: () => ({ key: "" }) }, appRef));
 */
export function angularBlock<T extends BlockData>(
  def: Omit<BlockDefinition<T>, "render"> & { component: Type<unknown> },
  appRef: ApplicationRef,
  environmentInjector: EnvironmentInjector = appRef.injector,
): BlockDefinition<T> {
  const { component, ...rest } = def;
  return {
    ...rest,
    render(ctx) {
      const ref = createComponent(component, { environmentInjector, hostElement: ctx.container });
      const inputs: AngularBlockInputs<T> = {
        data: ctx.data,
        blockId: ctx.blockId,
        editable: ctx.editable,
        update: ctx.update,
        remove: ctx.remove,
        editor: ctx.editor,
      };
      for (const [name, value] of Object.entries(inputs)) {
        try {
          ref.setInput(name, value);
        } catch {
          /* component does not declare this input */
        }
      }
      appRef.attachView(ref.hostView);
      ref.changeDetectorRef.detectChanges();
      return {
        update: (data) => {
          ref.setInput("data", data);
          ref.changeDetectorRef.detectChanges();
        },
        destroy: () => {
          appRef.detachView(ref.hostView);
          ref.destroy();
        },
      };
    },
  };
}
