import {
  type AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  Directive,
  ElementRef,
  EventEmitter,
  Input,
  inject,
  NgZone,
  type OnDestroy,
  Output,
} from "@angular/core";
import { createEditor, createEditorUI, type EditorInstance, type EditorOptions } from "@nemotron/core";

/**
 * Batteries-included editor:
 *   <rte-editor [options]="opts" (ready)="editor = $event" (contentChange)="save($event)" />
 *
 * Runs outside Angular's zone so keystrokes never trigger change detection;
 * outputs re-enter the zone.
 */
@Component({
  selector: "rte-editor",
  standalone: true,
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "rte-editor" },
})
export class EditorComponent implements AfterViewInit, OnDestroy {
  @Input() options: EditorOptions = {};
  /** Render default toolbar + slash menu. */
  @Input() ui = true;
  @Output() readonly ready = new EventEmitter<EditorInstance>();
  @Output() readonly contentChange = new EventEmitter<EditorInstance>();

  editor: EditorInstance | null = null;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly zone = inject(NgZone);
  private dispose: (() => void) | null = null;

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      const editor = createEditor(this.options);
      this.editor = editor;
      this.dispose = this.ui ? createEditorUI(editor, this.host.nativeElement) : editor.mount(this.host.nativeElement);
      editor.on("change", () => this.zone.run(() => this.contentChange.emit(editor)));
    });
    this.ready.emit(this.editor!);
  }

  ngOnDestroy(): void {
    this.dispose?.();
    this.editor?.destroy();
    this.editor = null;
  }
}

/**
 * Attach a headless editor to any element:
 *   <div rteEditor [rteEditorOptions]="opts" #ed="rteEditor"></div>
 */
@Directive({ selector: "[rteEditor]", standalone: true, exportAs: "rteEditor" })
export class EditorDirective implements AfterViewInit, OnDestroy {
  @Input() rteEditorOptions: EditorOptions = {};
  @Output() readonly rteEditorReady = new EventEmitter<EditorInstance>();

  editor: EditorInstance | null = null;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly zone = inject(NgZone);
  private unmount: (() => void) | null = null;

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      this.editor = createEditor(this.rteEditorOptions);
      this.unmount = this.editor.mount(this.host.nativeElement);
    });
    this.rteEditorReady.emit(this.editor!);
  }

  ngOnDestroy(): void {
    this.unmount?.();
    this.editor?.destroy();
  }
}
