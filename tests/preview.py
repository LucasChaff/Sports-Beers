"""Offline smoke test and README screenshots. Run from repository root."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse

root = Path.cwd()
origin = 'http://localhost:8000/'
def local_only(route):
    url = route.request.url
    if 'cdn.jsdelivr.net/npm/@supabase/' in url:
        return route.fulfill(content_type='application/javascript',body='window.supabase={createClient:()=>({})}')
    if not url.startswith(origin):
        return route.abort()
    path = urlparse(url).path.strip('/') or 'index.html'
    if path == 'js/boot.js':
        assert (root/path).read_text().strip() == 'init();'
        return route.fulfill(content_type='application/javascript',body='/* offline fixture */')
    file = (root/path).resolve()
    if root in file.parents and file.is_file():
        return route.fulfill(path=file)
    route.abort()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page=browser.new_page(viewport={'width':410,'height':820},device_scale_factor=2,service_workers='block')
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.route('**/*',local_only)
    page.goto(origin)
    page.evaluate("""() => {
      state.loading=false;
      state.players=['Alex','Lou','Sacha','Camille','Charlie','Noa'].map((name,i)=>({
        id:String(i+1),name,avatar_color:['#e8422a','#387fee','#159765','#a35de1','#de951d','#b13d71'][i]
      }));
      state.currentPlayer=state.players[1];
      for(const [i,[team1,team2]] of [['Boston','Miami'],['Denver','Phoenix'],['New York','Detroit'],['Houston','Dallas']].entries()){
        const id='s'+i;
        state.series.push({id,team1,team2,round:'Premier tour',status:i<2?'finished':'open',
          team1_seed:i+1,team2_seed:8-i,series_winner:i<2?team1:null,series_games:i<2?5:null});
        state.games[id]=Array.from({length:7},(_,k)=>({id:id+k,series_id:id,game_number:k+1,
          status:i<2&&k<5?'finished':'pending',winner:i<2&&k<5?(k===2?team2:team1):null}));
        if(i<2)state.players.forEach((p,j)=>state.predictions.push({player_id:p.id,series_id:id,
          predicted_series_winner:j<4?team1:team2,predicted_series_games:j===i?5:6,
          game_predictions:state.games[id].map((g,k)=>({game_number:k+1,predicted_winner:k<j?team2:team1}))}));
      }
      computeLeaderboard();
    }""")
    for view in ['leaderboard','predictions','series','bracket','mypicks','admin']:
        page.evaluate('(v)=>{state.currentPage=v;render()}',view)
        assert page.locator('#app').inner_text().strip() and not errors, errors
        print(view,page.locator('#app').inner_text()[:100])
        if view in ['leaderboard','predictions','series']:
            page.screenshot(animations='disabled',path=f'docs/images/{view}.png')
    browser.close()
