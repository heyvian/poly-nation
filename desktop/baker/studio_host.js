'use strict';

// Keep desktop edits in the same portable project format as web edits.
(async () => {
  const params = new URLSearchParams(location.search), key = params.get('key'),
    studio = params.get('engine') === 'studio';
  const endpoint = name => './' + name + '?key=' + encodeURIComponent(key);
  const button = document.createElement('button');
  let studioSettings;
  button.type = 'button';
  button.className = 'primary';
  button.textContent = studio ? 'Apply and rebuild' : 'View in Unreal';
  const cancel = document.createElement('button'), status = document.createElement('span');
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  status.setAttribute('role', 'status');
  if (studio) {
    document.title = 'Poly Nation Studio · Project settings';
    document.querySelector('.app-brand-name').textContent = 'Poly Nation Studio';
    $('windowsStudioDownload').hidden = true;
    $('openRationale').hidden = true;
    for (const [id, selector] of [
      ['visitorCount', '.field'], ['siteVisitors', 'label'],
      ['simPeople', '.readout'], ['simPeopleOutside', '.readout'],
      ['siteBuildingPeople', '.readout'], ['siteDistrictPeople', '.readout']
    ]) $(id).closest(selector).style.display = 'none';
    $('siteVisitorNote').hidden = true;
    document.querySelector('.header-actions').append(status, cancel, button);
  } else {
    document.querySelector('.workspace-nav').append(button);
  }
  async function send(action, design) {
    button.disabled = true;
    cancel.disabled = true;
    status.textContent = '';
    try {
      const result = await fetch(endpoint(action), {
        method:'POST', headers:{'Content-Type':'application/json'}, body:design && JSON.stringify(design)
      });
      if (!result.ok) throw new Error();
      if (studio) return;
    } catch {
      if (studio) status.textContent = 'Studio could not accept the request. Try again.';
      else button.textContent = 'Could not open Unreal view';
    }
    button.disabled = false;
    cancel.disabled = false;
  }
  button.onclick = () => {
    const design = exportProjectData();
    if (design) {
      if (studioSettings) design.workspaces.studio = studioSettings;
      send(studio ? '__apply_project' : '__view_in_unreal', design);
    }
  };
  cancel.onclick = () => send('__cancel_project');
  if (!params.has('load')) return;
  button.disabled = true;
  try {
    const result = await fetch(endpoint('__incoming_project'));
    if (!result.ok) throw new Error('The project snapshot is unavailable.');
    const project = await result.json();
    if (!project?.state) throw new Error('The project snapshot has no design settings.');
    studioSettings = studio ? project.workspaces?.studio : undefined;
    await appWork.run('Opening the selected project…', () => {
      const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload',
        resumeDrawing = reload && initialWorkspace === 'drawings';
      restoreProjectInputs(project, { resumeDrawing });
      projectNavigation.restoreDesign(resumeDrawing
        ? { ...project.workspaces?.navigation, workspace:'drawings' }
        : studio ? { ...project.workspaces?.navigation, workspace:'massing', settingsVisible:true }
          : project.workspaces?.navigation);
    });
    button.disabled = false;
  } catch (error) {
    status.textContent = 'Could not open this project for editing.';
    if (!studio) button.disabled = false;
    console.error('Could not transfer the selected project to the authoring workspace', error);
  }
})();
