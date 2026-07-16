export namespace fsys {
	
	export class DirEntryDTO {
	    name: string;
	    path: string;
	    isDir: boolean;
	    gitStatus?: string;
	    hasChangedDescendant?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new DirEntryDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.path = source["path"];
	        this.isDir = source["isDir"];
	        this.gitStatus = source["gitStatus"];
	        this.hasChangedDescendant = source["hasChangedDescendant"];
	    }
	}
	export class WatchStateDTO {
	    folder: string;
	    watching: boolean;
	
	    static createFrom(source: any = {}) {
	        return new WatchStateDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.folder = source["folder"];
	        this.watching = source["watching"];
	    }
	}

}

export namespace git {
	
	export class DiffStatDTO {
	    added: number;
	    removed: number;
	
	    static createFrom(source: any = {}) {
	        return new DiffStatDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.added = source["added"];
	        this.removed = source["removed"];
	    }
	}
	export class GitStatusDTO {
	    branch: string;
	    repoRoot: string;
	
	    static createFrom(source: any = {}) {
	        return new GitStatusDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.branch = source["branch"];
	        this.repoRoot = source["repoRoot"];
	    }
	}

}

export namespace profile {
	
	export class ProfileDTO {
	    name: string;
	    configPath: string;
	
	    static createFrom(source: any = {}) {
	        return new ProfileDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.configPath = source["configPath"];
	    }
	}

}

export namespace session {
	
	export class SessionDTO {
	    id: string;
	    title: string;
	    folderPath: string;
	    repo: string;
	    profile: string;
	    launchTime: number;
	    status: string;
	    contextCurrent: number;
	    contextMax: number;
	    branch: string;
	    notificationState: string;
	
	    static createFrom(source: any = {}) {
	        return new SessionDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.folderPath = source["folderPath"];
	        this.repo = source["repo"];
	        this.profile = source["profile"];
	        this.launchTime = source["launchTime"];
	        this.status = source["status"];
	        this.contextCurrent = source["contextCurrent"];
	        this.contextMax = source["contextMax"];
	        this.branch = source["branch"];
	        this.notificationState = source["notificationState"];
	    }
	}

}

export namespace view {
	
	export class GroupDTO {
	    id: string;
	    viewId: string;
	    name: string;
	    position: number;
	    collapsed: boolean;
	    members: string[];
	
	    static createFrom(source: any = {}) {
	        return new GroupDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.viewId = source["viewId"];
	        this.name = source["name"];
	        this.position = source["position"];
	        this.collapsed = source["collapsed"];
	        this.members = source["members"];
	    }
	}
	export class ViewDTO {
	    id: string;
	    name: string;
	    position: number;
	    groupingMode: string;
	    sortMode: string;
	    filtersJson: string;
	    layoutJson: string;
	    groups: GroupDTO[];
	
	    static createFrom(source: any = {}) {
	        return new ViewDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.position = source["position"];
	        this.groupingMode = source["groupingMode"];
	        this.sortMode = source["sortMode"];
	        this.filtersJson = source["filtersJson"];
	        this.layoutJson = source["layoutJson"];
	        this.groups = this.convertValues(source["groups"], GroupDTO);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

