'use strict';

// This bridge adds one command to the established project tools. The exported
// document remains the source of truth for both geometry and architectural settings.
(async () => {
  const params = new URLSearchParams(location.search), key = params.get('key');
  const endpoint = name => './' + name + '?key=' + encodeURIComponent(key);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'primary';
  button.textContent = 'View in Unreal';
  document.querySelector('.workspace-nav').append(button);
  button.onclick = async () => {
    const design = exportProjectData();
    if (!design) return;
    button.disabled = true;
    try {
      const result = await fetch(endpoint('__view_in_unreal'), {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(design)
      });
      if (!result.ok) throw new Error();
    } catch {
      button.textContent = 'Could not open Unreal view';
    } finally {
      button.disabled = false;
    }
  };
  if (!params.has('load')) return;
  try {
    const result = await fetch(endpoint('__incoming_project'));
    if (!result.ok) return;
    const project = await result.json();
    await appWork.run('Opening the selected project…', () => {
      restoreProjectInputs(project);
      projectNavigation.restoreDesign(project.workspaces?.navigation);
    });
  } catch (error) {
    console.error('Could not transfer the selected project to the authoring workspace', error);
  }
})();
