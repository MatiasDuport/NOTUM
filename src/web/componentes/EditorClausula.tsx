import Bold from "@tiptap/extension-bold";
import Document from "@tiptap/extension-document";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import { UndoRedo } from "@tiptap/extensions";
import { EditorContent, type JSONContent, useEditor, useEditorState } from "@tiptap/react";
import { useEffect, useRef } from "react";
import type { Parrafo } from "#shared/minuta.ts";
import { Aviso, Boton, useAccion } from "./ui.tsx";

const EXTENSIONES = [Document, Paragraph, Text, Bold, UndoRedo];

const aDocumento = (parrafos: Parrafo[]): JSONContent => ({
  type: "doc",
  content: (parrafos.length ? parrafos : [[]]).map((p) => ({
    type: "paragraph",
    content: p
      .filter((t) => t.texto)
      .map((t) => ({ type: "text", text: t.texto, ...(t.negrita ? { marks: [{ type: "bold" }] } : {}) })),
  })),
});
const aParrafos = (doc: JSONContent): Parrafo[] =>
  (doc.content ?? [])
    .map((p) =>
      (p.content ?? []).map((t) => ({
        texto: t.text ?? "",
        negrita: Boolean(t.marks?.some((m) => m.type === "bold")),
      })),
    )
    .filter((p) => p.some((t) => t.texto.trim()));

/** Edita una cláusula en su sitio. Se guarda al salir de ella. */
export default function EditorClausula({
  nombre,
  parrafos,
  alGuardar,
  alCerrar,
}: {
  nombre: string;
  parrafos: Parrafo[];
  alGuardar: (p: Parrafo[]) => Promise<void>;
  alCerrar: () => void;
}) {
  const { ocupado, error, correr } = useAccion();
  const caja = useRef<HTMLDivElement>(null);
  const editor = useEditor({
    extensions: EXTENSIONES,
    content: aDocumento(parrafos),
    autofocus: "end",
    // La política de seguridad de la página no admite estilos puestos por código: están en tema.css.
    injectCSS: false,
    shouldRerenderOnTransaction: false,
    editorProps: { attributes: { role: "textbox", "aria-multiline": "true", "aria-label": nombre } },
  });
  const negrita = useEditorState({ editor, selector: ({ editor: e }) => e?.isActive("bold") ?? false });
  const inicial = useRef(JSON.stringify(parrafos));
  const cambio = () => {
    const nuevos = aParrafos(editor.getJSON());
    return JSON.stringify(nuevos) === inicial.current ? null : nuevos;
  };
  const guardar = async () => {
    if (ocupado) return;
    const nuevos = cambio();
    if (!nuevos || (await correr(() => alGuardar(nuevos)))) alCerrar();
  };
  useEffect(() => {
    const avisar = (e: BeforeUnloadEvent) => {
      if (JSON.stringify(aParrafos(editor.getJSON())) !== inicial.current) e.preventDefault();
    };
    addEventListener("beforeunload", avisar);
    return () => removeEventListener("beforeunload", avisar);
  }, [editor]);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: agrupa el editor y sus botones para saber cuándo se sale.
    <div
      ref={caja}
      className="-mx-2 rounded px-2 outline-2 outline-papel-accion"
      onBlur={(e) => {
        // Cambiar de ventana no es salir de la cláusula.
        if (document.hasFocus() && !caja.current?.contains(e.relatedTarget)) void guardar();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") alCerrar();
      }}
    >
      <EditorContent editor={editor} />
      <div className="flex flex-wrap gap-2 py-2 font-sans text-texto">
        <Boton
          aria-pressed={negrita}
          className={negrita ? "border-accion font-bold" : "font-bold"}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          Negrita
        </Boton>
        <Boton variante="principal" ocupado={ocupado} onClick={guardar}>
          Guardar
        </Boton>
        <Boton onClick={alCerrar}>Descartar</Boton>
      </div>
      {error && <Aviso>{error}</Aviso>}
    </div>
  );
}
