import { useEffect, useRef, useState } from 'react'
import { ChevronRight, Ellipsis, Folder, FolderOpen, Pencil, Plus } from 'lucide-react'
import type { Recent } from './model'

type Props = {
  projects: Recent[]
  create(): void
  openFile(): void
  openProject(file: string): void
  renameProject(project: Recent): void
}

export function ProjectLibrary({projects, create, openFile, openProject, renameProject}: Props) {
  const [menu, setMenu] = useState<string | null>(null)
  const actions = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menu) return
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !actions.current?.contains(event.target)) setMenu(null)
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      actions.current?.querySelector('button')?.focus()
      setMenu(null)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])

  return <section className="library">
    <div className="home-heading">
      <h1>Мої проєкти</h1>
      <button onClick={openFile}><FolderOpen/>Відкрити з диска</button>
    </div>
    <ul className="project-list" aria-label="Проєкти">
      <li className="project-row">
        <button className="project-row-main" onClick={create}>
          <Plus/><strong>Створити проєкт</strong><ChevronRight className="project-row-arrow"/>
        </button>
      </li>
      {projects.map(project => <li className="project-row" key={project.File}>
        <button className="project-row-main" title={project.File} onClick={() => { setMenu(null); openProject(project.File) }}>
          <Folder/><span><strong>{project.Title}</strong><small>{project.File}</small></span>
          <ChevronRight className="project-row-arrow"/>
        </button>
        <div className="project-actions" ref={menu === project.File ? actions : undefined}>
          <button className="tool" title="Дії проєкту" aria-label={'Дії проєкту «'+project.Title+'»'}
            aria-expanded={menu === project.File} onClick={() => setMenu(menu === project.File ? null : project.File)}>
            <Ellipsis/>
          </button>
          {menu === project.File && <div className="page-menu">
            <button onClick={() => { setMenu(null); renameProject(project) }}><Pencil/>Перейменувати</button>
          </div>}
        </div>
      </li>)}
    </ul>
  </section>
}
