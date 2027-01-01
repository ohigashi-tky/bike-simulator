/* three.js r128 GLTFLoader（MIT, three.js authors）／meshoptimizer decoder（MIT, Arseny Kapoulkine）／LSX-R1 */
( function () {

	class GLTFLoader extends THREE.Loader {

		constructor( manager ) {

			super( manager );
			this.dracoLoader = null;
			this.ktx2Loader = null;
			this.meshoptDecoder = null;
			this.pluginCallbacks = [];
			this.register( function ( parser ) {

				return new GLTFMaterialsClearcoatExtension( parser );

			} );
			this.register( function ( parser ) {

				return new GLTFTextureBasisUExtension( parser );

			} );
			this.register( function ( parser ) {

				return new GLTFTextureWebPExtension( parser );

			} );
			this.register( function ( parser ) {

				return new GLTFMaterialsTransmissionExtension( parser );

			} );
			this.register( function ( parser ) {

				return new GLTFLightsExtension( parser );

			} );
			this.register( function ( parser ) {

				return new GLTFMeshoptCompression( parser );

			} );

		}

		load( url, onLoad, onProgress, onError ) {

			const scope = this;
			let resourcePath;

			if ( this.resourcePath !== '' ) {

				resourcePath = this.resourcePath;

			} else if ( this.path !== '' ) {

				resourcePath = this.path;

			} else {

				resourcePath = THREE.LoaderUtils.extractUrlBase( url );

			} // Tells the LoadingManager to track an extra item, which resolves after
			// the model is fully loaded. This means the count of items loaded will
			// be incorrect, but ensures manager.onLoad() does not fire early.


			this.manager.itemStart( url );

			const _onError = function ( e ) {

				if ( onError ) {

					onError( e );

				} else {

					console.error( e );

				}

				scope.manager.itemError( url );
				scope.manager.itemEnd( url );

			};

			const loader = new THREE.FileLoader( this.manager );
			loader.setPath( this.path );
			loader.setResponseType( 'arraybuffer' );
			loader.setRequestHeader( this.requestHeader );
			loader.setWithCredentials( this.withCredentials );
			loader.load( url, function ( data ) {

				try {

					scope.parse( data, resourcePath, function ( gltf ) {

						onLoad( gltf );
						scope.manager.itemEnd( url );

					}, _onError );

				} catch ( e ) {

					_onError( e );

				}

			}, onProgress, _onError );

		}

		setDRACOLoader( dracoLoader ) {

			this.dracoLoader = dracoLoader;
			return this;

		}

		setDDSLoader() {

			throw new Error( 'THREE.GLTFLoader: "MSFT_texture_dds" no longer supported. Please update to "KHR_texture_basisu".' );

		}

		setKTX2Loader( ktx2Loader ) {

			this.ktx2Loader = ktx2Loader;
			return this;

		}

		setMeshoptDecoder( meshoptDecoder ) {

			this.meshoptDecoder = meshoptDecoder;
			return this;

		}

		register( callback ) {

			if ( this.pluginCallbacks.indexOf( callback ) === - 1 ) {

				this.pluginCallbacks.push( callback );

			}

			return this;

		}

		unregister( callback ) {

			if ( this.pluginCallbacks.indexOf( callback ) !== - 1 ) {

				this.pluginCallbacks.splice( this.pluginCallbacks.indexOf( callback ), 1 );

			}

			return this;

		}

		parse( data, path, onLoad, onError ) {

			let content;
			const extensions = {};
			const plugins = {};

			if ( typeof data === 'string' ) {

				content = data;

			} else {

				const magic = THREE.LoaderUtils.decodeText( new Uint8Array( data, 0, 4 ) );

				if ( magic === BINARY_EXTENSION_HEADER_MAGIC ) {

					try {

						extensions[ EXTENSIONS.KHR_BINARY_GLTF ] = new GLTFBinaryExtension( data );

					} catch ( error ) {

						if ( onError ) onError( error );
						return;

					}

					content = extensions[ EXTENSIONS.KHR_BINARY_GLTF ].content;

				} else {

					content = THREE.LoaderUtils.decodeText( new Uint8Array( data ) );

				}

			}

			const json = JSON.parse( content );

			if ( json.asset === undefined || json.asset.version[ 0 ] < 2 ) {

				if ( onError ) onError( new Error( 'THREE.GLTFLoader: Unsupported asset. glTF versions >=2.0 are supported.' ) );
				return;

			}

			const parser = new GLTFParser( json, {
				path: path || this.resourcePath || '',
				crossOrigin: this.crossOrigin,
				requestHeader: this.requestHeader,
				manager: this.manager,
				ktx2Loader: this.ktx2Loader,
				meshoptDecoder: this.meshoptDecoder
			} );
			parser.fileLoader.setRequestHeader( this.requestHeader );

			for ( let i = 0; i < this.pluginCallbacks.length; i ++ ) {

				const plugin = this.pluginCallbacks[ i ]( parser );
				plugins[ plugin.name ] = plugin; // Workaround to avoid determining as unknown extension
				// in addUnknownExtensionsToUserData().
				// Remove this workaround if we move all the existing
				// extension handlers to plugin system

				extensions[ plugin.name ] = true;

			}

			if ( json.extensionsUsed ) {

				for ( let i = 0; i < json.extensionsUsed.length; ++ i ) {

					const extensionName = json.extensionsUsed[ i ];
					const extensionsRequired = json.extensionsRequired || [];

					switch ( extensionName ) {

						case EXTENSIONS.KHR_MATERIALS_UNLIT:
							extensions[ extensionName ] = new GLTFMaterialsUnlitExtension();
							break;

						case EXTENSIONS.KHR_MATERIALS_PBR_SPECULAR_GLOSSINESS:
							extensions[ extensionName ] = new GLTFMaterialsPbrSpecularGlossinessExtension();
							break;

						case EXTENSIONS.KHR_DRACO_MESH_COMPRESSION:
							extensions[ extensionName ] = new GLTFDracoMeshCompressionExtension( json, this.dracoLoader );
							break;

						case EXTENSIONS.KHR_TEXTURE_TRANSFORM:
							extensions[ extensionName ] = new GLTFTextureTransformExtension();
							break;

						case EXTENSIONS.KHR_MESH_QUANTIZATION:
							extensions[ extensionName ] = new GLTFMeshQuantizationExtension();
							break;

						default:
							if ( extensionsRequired.indexOf( extensionName ) >= 0 && plugins[ extensionName ] === undefined ) {

								console.warn( 'THREE.GLTFLoader: Unknown extension "' + extensionName + '".' );

							}

					}

				}

			}

			parser.setExtensions( extensions );
			parser.setPlugins( plugins );
			parser.parse( onLoad, onError );

		}

	}
	/* GLTFREGISTRY */


	function GLTFRegistry() {

		let objects = {};
		return {
			get: function ( key ) {

				return objects[ key ];

			},
			add: function ( key, object ) {

				objects[ key ] = object;

			},
			remove: function ( key ) {

				delete objects[ key ];

			},
			removeAll: function () {

				objects = {};

			}
		};

	}
	/*********************************/

	/********** EXTENSIONS ***********/

	/*********************************/


	const EXTENSIONS = {
		KHR_BINARY_GLTF: 'KHR_binary_glTF',
		KHR_DRACO_MESH_COMPRESSION: 'KHR_draco_mesh_compression',
		KHR_LIGHTS_PUNCTUAL: 'KHR_lights_punctual',
		KHR_MATERIALS_CLEARCOAT: 'KHR_materials_clearcoat',
		KHR_MATERIALS_PBR_SPECULAR_GLOSSINESS: 'KHR_materials_pbrSpecularGlossiness',
		KHR_MATERIALS_TRANSMISSION: 'KHR_materials_transmission',
		KHR_MATERIALS_UNLIT: 'KHR_materials_unlit',
		KHR_TEXTURE_BASISU: 'KHR_texture_basisu',
		KHR_TEXTURE_TRANSFORM: 'KHR_texture_transform',
		KHR_MESH_QUANTIZATION: 'KHR_mesh_quantization',
		EXT_TEXTURE_WEBP: 'EXT_texture_webp',
		EXT_MESHOPT_COMPRESSION: 'EXT_meshopt_compression'
	};
	/**
	 * Punctual Lights Extension
	 *
	 * Specification: https://github.com/KhronosGroup/glTF/tree/master/extensions/2.0/Khronos/KHR_lights_punctual
	 */

	class GLTFLightsExtension {

		constructor( parser ) {

			this.parser = parser;
			this.name = EXTENSIONS.KHR_LIGHTS_PUNCTUAL; // THREE.Object3D instance caches

			this.cache = {
				refs: {},
				uses: {}
			};

		}

		_markDefs() {

			const parser = this.parser;
			const nodeDefs = this.parser.json.nodes || [];

			for ( let nodeIndex = 0, nodeLength = nodeDefs.length; nodeIndex < nodeLength; nodeIndex ++ ) {

				const nodeDef = nodeDefs[ nodeIndex ];

				if ( nodeDef.extensions && nodeDef.extensions[ this.name ] && nodeDef.extensions[ this.name ].light !== undefined ) {

					parser._addNodeRef( this.cache, nodeDef.extensions[ this.name ].light );

				}

			}

		}

		_loadLight( lightIndex ) {

			const parser = this.parser;
			const cacheKey = 'light:' + lightIndex;
			let dependency = parser.cache.get( cacheKey );
			if ( dependency ) return dependency;
			const json = parser.json;
			const extensions = json.extensions && json.extensions[ this.name ] || {};
			const lightDefs = extensions.lights || [];
			const lightDef = lightDefs[ lightIndex ];
			let lightNode;
			const color = new THREE.Color( 0xffffff );
			if ( lightDef.color !== undefined ) color.fromArray( lightDef.color );
			const range = lightDef.range !== undefined ? lightDef.range : 0;

			switch ( lightDef.type ) {

				case 'directional':
					lightNode = new THREE.DirectionalLight( color );
					lightNode.target.position.set( 0, 0, - 1 );
					lightNode.add( lightNode.target );
					break;

				case 'point':
					lightNode = new THREE.PointLight( color );
					lightNode.distance = range;
					break;

				case 'spot':
					lightNode = new THREE.SpotLight( color );
					lightNode.distance = range; // Handle spotlight properties.

					lightDef.spot = lightDef.spot || {};
					lightDef.spot.innerConeAngle = lightDef.spot.innerConeAngle !== undefined ? lightDef.spot.innerConeAngle : 0;
					lightDef.spot.outerConeAngle = lightDef.spot.outerConeAngle !== undefined ? lightDef.spot.outerConeAngle : Math.PI / 4.0;
					lightNode.angle = lightDef.spot.outerConeAngle;
					lightNode.penumbra = 1.0 - lightDef.spot.innerConeAngle / lightDef.spot.outerConeAngle;
					lightNode.target.position.set( 0, 0, - 1 );
					lightNode.add( lightNode.target );
					break;

				default:
					throw new Error( 'THREE.GLTFLoader: Unexpected light type: ' + lightDef.type );

			} // Some lights (e.g. spot) default to a position other than the origin. Reset the position
			// here, because node-level parsing will only override position if explicitly specified.


			lightNode.position.set( 0, 0, 0 );
			lightNode.decay = 2;
			if ( lightDef.intensity !== undefined ) lightNode.intensity = lightDef.intensity;
			lightNode.name = parser.createUniqueName( lightDef.name || 'light_' + lightIndex );
			dependency = Promise.resolve( lightNode );
			parser.cache.add( cacheKey, dependency );
			return dependency;

		}

		createNodeAttachment( nodeIndex ) {

			const self = this;
			const parser = this.parser;
			const json = parser.json;
			const nodeDef = json.nodes[ nodeIndex ];
			const lightDef = nodeDef.extensions && nodeDef.extensions[ this.name ] || {};
			const lightIndex = lightDef.light;
			if ( lightIndex === undefined ) return null;
			return this._loadLight( lightIndex ).then( function ( light ) {

				return parser._getNodeRef( self.cache, lightIndex, light );

			} );

		}

	}
	/**
	 * Unlit Materials Extension
	 *
	 * Specification: https://github.com/KhronosGroup/glTF/tree/master/extensions/2.0/Khronos/KHR_materials_unlit
	 */


	class GLTFMaterialsUnlitExtension {

		constructor() {

			this.name = EXTENSIONS.KHR_MATERIALS_UNLIT;

		}

		getMaterialType() {

			return THREE.MeshBasicMaterial;

		}

		extendParams( materialParams, materialDef, parser ) {

			const pending = [];
			materialParams.color = new THREE.Color( 1.0, 1.0, 1.0 );
			materialParams.opacity = 1.0;
			const metallicRoughness = materialDef.pbrMetallicRoughness;

			if ( metallicRoughness ) {

				if ( Array.isArray( metallicRoughness.baseColorFactor ) ) {

					const array = metallicRoughness.baseColorFactor;
					materialParams.color.fromArray( array );
					materialParams.opacity = array[ 3 ];

				}

				if ( metallicRoughness.baseColorTexture !== undefined ) {

					pending.push( parser.assignTexture( materialParams, 'map', metallicRoughness.baseColorTexture ) );

				}

			}

			return Promise.all( pending );

		}

	}
	/**
	 * Clearcoat Materials Extension
	 *
	 * Specification: https://github.com/KhronosGroup/glTF/tree/master/extensions/2.0/Khronos/KHR_materials_clearcoat
	 */


	class GLTFMaterialsClearcoatExtension {

		constructor( parser ) {

			this.parser = parser;
			this.name = EXTENSIONS.KHR_MATERIALS_CLEARCOAT;

		}

		getMaterialType( materialIndex ) {

			const parser = this.parser;
			const materialDef = parser.json.materials[ materialIndex ];
			if ( ! materialDef.extensions || ! materialDef.extensions[ this.name ] ) return null;
			return THREE.MeshPhysicalMaterial;

		}

		extendMaterialParams( materialIndex, materialParams ) {

			const parser = this.parser;
			const materialDef = parser.json.materials[ materialIndex ];

			if ( ! materialDef.extensions || ! materialDef.extensions[ this.name ] ) {

				return Promise.resolve();

			}

			const pending = [];
			const extension = materialDef.extensions[ this.name ];

			if ( extension.clearcoatFactor !== undefined ) {

				materialParams.clearcoat = extension.clearcoatFactor;

			}

			if ( extension.clearcoatTexture !== undefined ) {

				pending.push( parser.assignTexture( materialParams, 'clearcoatMap', extension.clearcoatTexture ) );

			}

			if ( extension.clearcoatRoughnessFactor !== undefined ) {

				materialParams.clearcoatRoughness = extension.clearcoatRoughnessFactor;

			}

			if ( extension.clearcoatRoughnessTexture !== undefined ) {

				pending.push( parser.assignTexture( materialParams, 'clearcoatRoughnessMap', extension.clearcoatRoughnessTexture ) );

			}

			if ( extension.clearcoatNormalTexture !== undefined ) {

				pending.push( parser.assignTexture( materialParams, 'clearcoatNormalMap', extension.clearcoatNormalTexture ) );

				if ( extension.clearcoatNormalTexture.scale !== undefined ) {

					const scale = extension.clearcoatNormalTexture.scale; // https://github.com/mrdoob/three.js/issues/11438#issuecomment-507003995

					materialParams.clearcoatNormalScale = new THREE.Vector2( scale, - scale );

				}

			}

			return Promise.all( pending );

		}

	}
	/**
	 * Transmission Materials Extension
	 *
	 * Specification: https://github.com/KhronosGroup/glTF/tree/master/extensions/2.0/Khronos/KHR_materials_transmission
	 * Draft: https://github.com/KhronosGroup/glTF/pull/1698
	 */


	class GLTFMaterialsTransmissionExtension {

		constructor( parser ) {

			this.parser = parser;
			this.name = EXTENSIONS.KHR_MATERIALS_TRANSMISSION;

		}

		getMaterialType( materialIndex ) {

			const parser = this.parser;
			const materialDef = parser.json.materials[ materialIndex ];
			if ( ! materialDef.extensions || ! materialDef.extensions[ this.name ] ) return null;
			return THREE.MeshPhysicalMaterial;

		}

		extendMaterialParams( materialIndex, materialParams ) {

			const parser = this.parser;
			const materialDef = parser.json.materials[ materialIndex ];

			if ( ! materialDef.extensions || ! materialDef.extensions[ this.name ] ) {

				return Promise.resolve();

			}

			const pending = [];
			const extension = materialDef.extensions[ this.name ];

			if ( extension.transmissionFactor !== undefined ) {

				materialParams.transmission = extension.transmissionFactor;

			}

			if ( extension.transmissionTexture !== undefined ) {

				pending.push( parser.assignTexture( materialParams, 'transmissionMap', extension.transmissionTexture ) );

			}

			return Promise.all( pending );

		}

	}
	/**
	 * BasisU Texture Extension
	 *
	 * Specification: https://github.com/KhronosGroup/glTF/tree/master/extensions/2.0/Khronos/KHR_texture_basisu
	 */


	class GLTFTextureBasisUExtension {

		constructor( parser ) {

			this.parser = parser;
			this.name = EXTENSIONS.KHR_TEXTURE_BASISU;

		}

		loadTexture( textureIndex ) {

			const parser = this.parser;
			const json = parser.json;
			const textureDef = json.textures[ textureIndex ];

			if ( ! textureDef.extensions || ! textureDef.extensions[ this.name ] ) {

				return null;

			}

			const extension = textureDef.extensions[ this.name ];
			const source = json.images[ extension.source ];
			const loader = parser.options.ktx2Loader;

			if ( ! loader ) {

				if ( json.extensionsRequired && json.extensionsRequired.indexOf( this.name ) >= 0 ) {

					throw new Error( 'THREE.GLTFLoader: setKTX2Loader must be called before loading KTX2 textures' );

				} else {

					// Assumes that the extension is optional and that a fallback texture is present
					return null;

				}

			}

			return parser.loadTextureImage( textureIndex, source, loader );

		}

	}
	/**
	 * WebP Texture Extension
	 *
	 * Specification: https://github.com/KhronosGroup/glTF/tree/master/extensions/2.0/Vendor/EXT_texture_webp
	 */


	class GLTFTextureWebPExtension {

		constructor( parser ) {

			this.parser = parser;
			this.name = EXTENSIONS.EXT_TEXTURE_WEBP;
			this.isSupported = null;

		}

		loadTexture( textureIndex ) {

			const name = this.name;
			const parser = this.parser;
			const json = parser.json;
			const textureDef = json.textures[ textureIndex ];

			if ( ! textureDef.extensions || ! textureDef.extensions[ name ] ) {

				return null;

			}

			const extension = textureDef.extensions[ name ];
			const source = json.images[ extension.source ];
			let loader = parser.textureLoader;

			if ( source.uri ) {

				const handler = parser.options.manager.getHandler( source.uri );
				if ( handler !== null ) loader = handler;

			}

			return this.detectSupport().then( function ( isSupported ) {

				if ( isSupported ) return parser.loadTextureImage( textureIndex, source, loader );

				if ( json.extensionsRequired && json.extensionsRequired.indexOf( name ) >= 0 ) {

					throw new Error( 'THREE.GLTFLoader: WebP required by asset but unsupported.' );

				} // Fall back to PNG or JPEG.


				return parser.loadTexture( textureIndex );

			} );

		}

		detectSupport() {

			if ( ! this.isSupported ) {

				this.isSupported = new Promise( function ( resolve ) {

					const image = new Image(); // Lossy test image. Support for lossy images doesn't guarantee support for all
					// WebP images, unfortunately.

					image.src = 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';

					image.onload = image.onerror = function () {

						resolve( image.height === 1 );

					};

				} );

			}

			return this.isSupported;

		}

	}
	/**
	* meshopt BufferView Compression Extension
	*
	* Specification: https://github.com/KhronosGroup/glTF/tree/master/extensions/2.0/Vendor/EXT_meshopt_compression
	*/


	class GLTFMeshoptCompression {

		constructor( parser ) {

			this.name = EXTENSIONS.EXT_MESHOPT_COMPRESSION;
			this.parser = parser;

		}

		loadBufferView( index ) {

			const json = this.parser.json;
			const bufferView = json.bufferViews[ index ];

			if ( bufferView.extensions && bufferView.extensions[ this.name ] ) {

				const extensionDef = bufferView.extensions[ this.name ];
				const buffer = this.parser.getDependency( 'buffer', extensionDef.buffer );
				const decoder = this.parser.options.meshoptDecoder;

				if ( ! decoder || ! decoder.supported ) {

					if ( json.extensionsRequired && json.extensionsRequired.indexOf( this.name ) >= 0 ) {

						throw new Error( 'THREE.GLTFLoader: setMeshoptDecoder must be called before loading compressed files' );

					} else {

						// Assumes that the extension is optional and that fallback buffer data is present
						return null;

					}

				}

				return Promise.all( [ buffer, decoder.ready ] ).then( function ( res ) {

					const byteOffset = extensionDef.byteOffset || 0;
					const byteLength = extensionDef.byteLength || 0;
					const count = extensionDef.count;
					const stride = extensionDef.byteStride;
					const result = new ArrayBuffer( count * stride );
					const source = new Uint8Array( res[ 0 ], byteOffset, byteLength );
					decoder.decodeGltfBuffer( new Uint8Array( result ), count, stride, source, extensionDef.mode, extensionDef.filter );
					return result;

				} );

			} else {

				return null;

			}

		}

	}
	/* BINARY EXTENSION */


	const BINARY_EXTENSION_HEADER_MAGIC = 'glTF';
	const BINARY_EXTENSION_HEADER_LENGTH = 12;
	const BINARY_EXTENSION_CHUNK_TYPES = {
		JSON: 0x4E4F534A,
		BIN: 0x004E4942
	};

	class GLTFBinaryExtension {

		constructor( data ) {

			this.name = EXTENSIONS.KHR_BINARY_GLTF;
			this.content = null;
			this.body = null;
			const headerView = new DataView( data, 0, BINARY_EXTENSION_HEADER_LENGTH );
			this.header = {
				magic: THREE.LoaderUtils.decodeText( new Uint8Array( data.slice( 0, 4 ) ) ),
				version: headerView.getUint32( 4, true ),
				length: headerView.getUint32( 8, true )
			};

			if ( this.header.magic !== BINARY_EXTENSION_HEADER_MAGIC ) {

				throw new Error( 'THREE.GLTFLoader: Unsupported glTF-Binary header.' );

			} else if ( this.header.version < 2.0 ) {

				throw new Error( 'THREE.GLTFLoader: Legacy binary file detected.' );

			}

			const chunkContentsLength = this.header.length - BINARY_EXTENSION_HEADER_LENGTH;
			const chunkView = new DataView( data, BINARY_EXTENSION_HEADER_LENGTH );
			let chunkIndex = 0;

			while ( chunkIndex < chunkContentsLength ) {

				const chunkLength = chunkView.getUint32( chunkIndex, true );
				chunkIndex += 4;
				const chunkType = chunkView.getUint32( chunkIndex, true );
				chunkIndex += 4;

				if ( chunkType === BINARY_EXTENSION_CHUNK_TYPES.JSON ) {

					const contentArray = new Uint8Array( data, BINARY_EXTENSION_HEADER_LENGTH + chunkIndex, chunkLength );
					this.content = THREE.LoaderUtils.decodeText( contentArray );

				} else if ( chunkType === BINARY_EXTENSION_CHUNK_TYPES.BIN ) {

					const byteOffset = BINARY_EXTENSION_HEADER_LENGTH + chunkIndex;
					this.body = data.slice( byteOffset, byteOffset + chunkLength );

				} // Clients must ignore chunks with unknown types.


				chunkIndex += chunkLength;

			}

			if ( this.content === null ) {

				throw new Error( 'THREE.GLTFLoader: JSON content not found.' );

			}

		}

	}
	/**
	 * DRACO THREE.Mesh Compression Extension
	 *
	 * Specification: https://github.com/KhronosGroup/glTF/tree/master/extensions/2.0/Khronos/KHR_draco_mesh_compression
	 */


	class GLTFDracoMeshCompressionExtension {

		constructor( json, dracoLoader ) {

			if ( ! dracoLoader ) {

				throw new Error( 'THREE.GLTFLoader: No DRACOLoader instance provided.' );

			}

			this.name = EXTENSIONS.KHR_DRACO_MESH_COMPRESSION;
			this.json = json;
			this.dracoLoader = dracoLoader;
			this.dracoLoader.preload();

		}

		decodePrimitive( primitive, parser ) {

			const json = this.json;
			const dracoLoader = this.dracoLoader;
			const bufferViewIndex = primitive.extensions[ this.name ].bufferView;
			const gltfAttributeMap = primitive.extensions[ this.name ].attributes;
			const threeAttributeMap = {};
			const attributeNormalizedMap = {};
			const attributeTypeMap = {};

			for ( const attributeName in gltfAttributeMap ) {

				const threeAttributeName = ATTRIBUTES[ attributeName ] || attributeName.toLowerCase();
				threeAttributeMap[ threeAttributeName ] = gltfAttributeMap[ attributeName ];

			}

			for ( const attributeName in primitive.attributes ) {

				const threeAttributeName = ATTRIBUTES[ attributeName ] || attributeName.toLowerCase();

				if ( gltfAttributeMap[ attributeName ] !== undefined ) {

					const accessorDef = json.accessors[ primitive.attributes[ attributeName ] ];
					const componentType = WEBGL_COMPONENT_TYPES[ accessorDef.componentType ];
					attributeTypeMap[ threeAttributeName ] = componentType;
					attributeNormalizedMap[ threeAttributeName ] = accessorDef.normalized === true;

				}

			}

			return parser.getDependency( 'bufferView', bufferViewIndex ).then( function ( bufferView ) {

				return new Promise( function ( resolve ) {

					dracoLoader.decodeDracoFile( bufferView, function ( geometry ) {

						for ( const attributeName in geometry.attributes ) {

							const attribute = geometry.attributes[ attributeName ];
							const normalized = attributeNormalizedMap[ attributeName ];
							if ( normalized !== undefined ) attribute.normalized = normalized;

						}

						resolve( geometry );

					}, threeAttributeMap, attributeTypeMap );

				} );

			} );

		}

	}
	/**
	 * Texture Transform Extension
	 *
	 * Specification: https://github.com/KhronosGroup/glTF/tree/master/extensions/2.0/Khronos/KHR_texture_transform
	 */


	class GLTFTextureTransformExtension {

		constructor() {

			this.name = EXTENSIONS.KHR_TEXTURE_TRANSFORM;

		}

		extendTexture( texture, transform ) {

			texture = texture.clone();

			if ( transform.offset !== undefined ) {

				texture.offset.fromArray( transform.offset );

			}

			if ( transform.rotation !== undefined ) {

				texture.rotation = transform.rotation;

			}

			if ( transform.scale !== undefined ) {

				texture.repeat.fromArray( transform.scale );

			}

			if ( transform.texCoord !== undefined ) {

				console.warn( 'THREE.GLTFLoader: Custom UV sets in "' + this.name + '" extension not yet supported.' );

			}

			texture.needsUpdate = true;
			return texture;

		}

	}
	/**
	 * Specular-Glossiness Extension
	 *
	 * Specification: https://github.com/KhronosGroup/glTF/tree/master/extensions/2.0/Khronos/KHR_materials_pbrSpecularGlossiness
	 */

	/**
	 * A sub class of StandardMaterial with some of the functionality
	 * changed via the `onBeforeCompile` callback
	 * @pailhead
	 */


	class GLTFMeshStandardSGMaterial extends THREE.MeshStandardMaterial {

		constructor( params ) {

			super();
			this.isGLTFSpecularGlossinessMaterial = true; //various chunks that need replacing

			const specularMapParsFragmentChunk = [ '#ifdef USE_SPECULARMAP', '	uniform sampler2D specularMap;', '#endif' ].join( '\n' );
			const glossinessMapParsFragmentChunk = [ '#ifdef USE_GLOSSINESSMAP', '	uniform sampler2D glossinessMap;', '#endif' ].join( '\n' );
			const specularMapFragmentChunk = [ 'vec3 specularFactor = specular;', '#ifdef USE_SPECULARMAP', '	vec4 texelSpecular = texture2D( specularMap, vUv );', '	texelSpecular = sRGBToLinear( texelSpecular );', '	// reads channel RGB, compatible with a glTF Specular-Glossiness (RGBA) texture', '	specularFactor *= texelSpecular.rgb;', '#endif' ].join( '\n' );
			const glossinessMapFragmentChunk = [ 'float glossinessFactor = glossiness;', '#ifdef USE_GLOSSINESSMAP', '	vec4 texelGlossiness = texture2D( glossinessMap, vUv );', '	// reads channel A, compatible with a glTF Specular-Glossiness (RGBA) texture', '	glossinessFactor *= texelGlossiness.a;', '#endif' ].join( '\n' );
			const lightPhysicalFragmentChunk = [ 'PhysicalMaterial material;', 'material.diffuseColor = diffuseColor.rgb * ( 1. - max( specularFactor.r, max( specularFactor.g, specularFactor.b ) ) );', 'vec3 dxy = max( abs( dFdx( geometryNormal ) ), abs( dFdy( geometryNormal ) ) );', 'float geometryRoughness = max( max( dxy.x, dxy.y ), dxy.z );', 'material.specularRoughness = max( 1.0 - glossinessFactor, 0.0525 ); // 0.0525 corresponds to the base mip of a 256 cubemap.', 'material.specularRoughness += geometryRoughness;', 'material.specularRoughness = min( material.specularRoughness, 1.0 );', 'material.specularColor = specularFactor;' ].join( '\n' );
			const uniforms = {
				specular: {
					value: new THREE.Color().setHex( 0xffffff )
				},
				glossiness: {
					value: 1
				},
				specularMap: {
					value: null
				},
				glossinessMap: {
					value: null
				}
			};
			this._extraUniforms = uniforms;

			this.onBeforeCompile = function ( shader ) {

				for ( const uniformName in uniforms ) {

					shader.uniforms[ uniformName ] = uniforms[ uniformName ];

				}

				shader.fragmentShader = shader.fragmentShader.replace( 'uniform float roughness;', 'uniform vec3 specular;' ).replace( 'uniform float metalness;', 'uniform float glossiness;' ).replace( '#include <roughnessmap_pars_fragment>', specularMapParsFragmentChunk ).replace( '#include <metalnessmap_pars_fragment>', glossinessMapParsFragmentChunk ).replace( '#include <roughnessmap_fragment>', specularMapFragmentChunk ).replace( '#include <metalnessmap_fragment>', glossinessMapFragmentChunk ).replace( '#include <lights_physical_fragment>', lightPhysicalFragmentChunk );

			};

			Object.defineProperties( this, {
				specular: {
					get: function () {

						return uniforms.specular.value;

					},
					set: function ( v ) {

						uniforms.specular.value = v;

					}
				},
				specularMap: {
					get: function () {

						return uniforms.specularMap.value;

					},
					set: function ( v ) {

						uniforms.specularMap.value = v;

						if ( v ) {

							this.defines.USE_SPECULARMAP = ''; // USE_UV is set by the renderer for specular maps

						} else {

							delete this.defines.USE_SPECULARMAP;

						}

					}
				},
				glossiness: {
					get: function () {

						return uniforms.glossiness.value;

					},
					set: function ( v ) {

						uniforms.glossiness.value = v;

					}
				},
				glossinessMap: {
					get: function () {

						return uniforms.glossinessMap.value;

					},
					set: function ( v ) {

						uniforms.glossinessMap.value = v;

						if ( v ) {

							this.defines.USE_GLOSSINESSMAP = '';
							this.defines.USE_UV = '';

						} else {

							delete this.defines.USE_GLOSSINESSMAP;
							delete this.defines.USE_UV;

						}

					}
				}
			} );
			delete this.metalness;
			delete this.roughness;
			delete this.metalnessMap;
			delete this.roughnessMap;
			this.setValues( params );

		}

		copy( source ) {

			super.copy( source );
			this.specularMap = source.specularMap;
			this.specular.copy( source.specular );
			this.glossinessMap = source.glossinessMap;
			this.glossiness = source.glossiness;
			delete this.metalness;
			delete this.roughness;
			delete this.metalnessMap;
			delete this.roughnessMap;
			return this;

		}

	}

	class GLTFMaterialsPbrSpecularGlossinessExtension {

		constructor() {

			this.name = EXTENSIONS.KHR_MATERIALS_PBR_SPECULAR_GLOSSINESS;
			this.specularGlossinessParams = [ 'color', 'map', 'lightMap', 'lightMapIntensity', 'aoMap', 'aoMapIntensity', 'emissive', 'emissiveIntensity', 'emissiveMap', 'bumpMap', 'bumpScale', 'normalMap', 'normalMapType', 'displacementMap', 'displacementScale', 'displacementBias', 'specularMap', 'specular', 'glossinessMap', 'glossiness', 'alphaMap', 'envMap', 'envMapIntensity', 'refractionRatio' ];

		}

		getMaterialType() {

			return GLTFMeshStandardSGMaterial;

		}

		extendParams( materialParams, materialDef, parser ) {

			const pbrSpecularGlossiness = materialDef.extensions[ this.name ];
			materialParams.color = new THREE.Color( 1.0, 1.0, 1.0 );
			materialParams.opacity = 1.0;
			const pending = [];

			if ( Array.isArray( pbrSpecularGlossiness.diffuseFactor ) ) {

				const array = pbrSpecularGlossiness.diffuseFactor;
				materialParams.color.fromArray( array );
				materialParams.opacity = array[ 3 ];

			}

			if ( pbrSpecularGlossiness.diffuseTexture !== undefined ) {

				pending.push( parser.assignTexture( materialParams, 'map', pbrSpecularGlossiness.diffuseTexture ) );

			}

			materialParams.emissive = new THREE.Color( 0.0, 0.0, 0.0 );
			materialParams.glossiness = pbrSpecularGlossiness.glossinessFactor !== undefined ? pbrSpecularGlossiness.glossinessFactor : 1.0;
			materialParams.specular = new THREE.Color( 1.0, 1.0, 1.0 );

			if ( Array.isArray( pbrSpecularGlossiness.specularFactor ) ) {

				materialParams.specular.fromArray( pbrSpecularGlossiness.specularFactor );

			}

			if ( pbrSpecularGlossiness.specularGlossinessTexture !== undefined ) {

				const specGlossMapDef = pbrSpecularGlossiness.specularGlossinessTexture;
				pending.push( parser.assignTexture( materialParams, 'glossinessMap', specGlossMapDef ) );
				pending.push( parser.assignTexture( materialParams, 'specularMap', specGlossMapDef ) );

			}

			return Promise.all( pending );

		}

		createMaterial( materialParams ) {

			const material = new GLTFMeshStandardSGMaterial( materialParams );
			material.fog = true;
			material.color = materialParams.color;
			material.map = materialParams.map === undefined ? null : materialParams.map;
			material.lightMap = null;
			material.lightMapIntensity = 1.0;
			material.aoMap = materialParams.aoMap === undefined ? null : materialParams.aoMap;
			material.aoMapIntensity = 1.0;
			material.emissive = materialParams.emissive;
			material.emissiveIntensity = 1.0;
			material.emissiveMap = materialParams.emissiveMap === undefined ? null : materialParams.emissiveMap;
			material.bumpMap = materialParams.bumpMap === undefined ? null : materialParams.bumpMap;
			material.bumpScale = 1;
			material.normalMap = materialParams.normalMap === undefined ? null : materialParams.normalMap;
			material.normalMapType = THREE.TangentSpaceNormalMap;
			if ( materialParams.normalScale ) material.normalScale = materialParams.normalScale;
			material.displacementMap = null;
			material.displacementScale = 1;
			material.displacementBias = 0;
			material.specularMap = materialParams.specularMap === undefined ? null : materialParams.specularMap;
			material.specular = materialParams.specular;
			material.glossinessMap = materialParams.glossinessMap === undefined ? null : materialParams.glossinessMap;
			material.glossiness = materialParams.glossiness;
			material.alphaMap = null;
			material.envMap = materialParams.envMap === undefined ? null : materialParams.envMap;
			material.envMapIntensity = 1.0;
			material.refractionRatio = 0.98;
			return material;

		}

	}
	/**
	 * THREE.Mesh Quantization Extension
	 *
	 * Specification: https://github.com/KhronosGroup/glTF/tree/master/extensions/2.0/Khronos/KHR_mesh_quantization
	 */


	class GLTFMeshQuantizationExtension {

		constructor() {

			this.name = EXTENSIONS.KHR_MESH_QUANTIZATION;

		}

	}
	/*********************************/

	/********** INTERPOLATION ********/

	/*********************************/
	// Spline Interpolation
	// Specification: https://github.com/KhronosGroup/glTF/blob/master/specification/2.0/README.md#appendix-c-spline-interpolation


	class GLTFCubicSplineInterpolant extends THREE.Interpolant {

		constructor( parameterPositions, sampleValues, sampleSize, resultBuffer ) {

			super( parameterPositions, sampleValues, sampleSize, resultBuffer );

		}

		copySampleValue_( index ) {

			// Copies a sample value to the result buffer. See description of glTF
			// CUBICSPLINE values layout in interpolate_() function below.
			const result = this.resultBuffer,
				values = this.sampleValues,
				valueSize = this.valueSize,
				offset = index * valueSize * 3 + valueSize;

			for ( let i = 0; i !== valueSize; i ++ ) {

				result[ i ] = values[ offset + i ];

			}

			return result;

		}

	}

	GLTFCubicSplineInterpolant.prototype.beforeStart_ = GLTFCubicSplineInterpolant.prototype.copySampleValue_;
	GLTFCubicSplineInterpolant.prototype.afterEnd_ = GLTFCubicSplineInterpolant.prototype.copySampleValue_;

	GLTFCubicSplineInterpolant.prototype.interpolate_ = function ( i1, t0, t, t1 ) {

		const result = this.resultBuffer;
		const values = this.sampleValues;
		const stride = this.valueSize;
		const stride2 = stride * 2;
		const stride3 = stride * 3;
		const td = t1 - t0;
		const p = ( t - t0 ) / td;
		const pp = p * p;
		const ppp = pp * p;
		const offset1 = i1 * stride3;
		const offset0 = offset1 - stride3;
		const s2 = - 2 * ppp + 3 * pp;
		const s3 = ppp - pp;
		const s0 = 1 - s2;
		const s1 = s3 - pp + p; // Layout of keyframe output values for CUBICSPLINE animations:
		//   [ inTangent_1, splineVertex_1, outTangent_1, inTangent_2, splineVertex_2, ... ]

		for ( let i = 0; i !== stride; i ++ ) {

			const p0 = values[ offset0 + i + stride ]; // splineVertex_k

			const m0 = values[ offset0 + i + stride2 ] * td; // outTangent_k * (t_k+1 - t_k)

			const p1 = values[ offset1 + i + stride ]; // splineVertex_k+1

			const m1 = values[ offset1 + i ] * td; // inTangent_k+1 * (t_k+1 - t_k)

			result[ i ] = s0 * p0 + s1 * m0 + s2 * p1 + s3 * m1;

		}

		return result;

	};
	/*********************************/

	/********** INTERNALS ************/

	/*********************************/

	/* CONSTANTS */


	const WEBGL_CONSTANTS = {
		FLOAT: 5126,
		//FLOAT_MAT2: 35674,
		FLOAT_MAT3: 35675,
		FLOAT_MAT4: 35676,
		FLOAT_VEC2: 35664,
		FLOAT_VEC3: 35665,
		FLOAT_VEC4: 35666,
		LINEAR: 9729,
		REPEAT: 10497,
		SAMPLER_2D: 35678,
		POINTS: 0,
		LINES: 1,
		LINE_LOOP: 2,
		LINE_STRIP: 3,
		TRIANGLES: 4,
		TRIANGLE_STRIP: 5,
		TRIANGLE_FAN: 6,
		UNSIGNED_BYTE: 5121,
		UNSIGNED_SHORT: 5123
	};
	const WEBGL_COMPONENT_TYPES = {
		5120: Int8Array,
		5121: Uint8Array,
		5122: Int16Array,
		5123: Uint16Array,
		5125: Uint32Array,
		5126: Float32Array
	};
	const WEBGL_FILTERS = {
		9728: THREE.NearestFilter,
		9729: THREE.LinearFilter,
		9984: THREE.NearestMipmapNearestFilter,
		9985: THREE.LinearMipmapNearestFilter,
		9986: THREE.NearestMipmapLinearFilter,
		9987: THREE.LinearMipmapLinearFilter
	};
	const WEBGL_WRAPPINGS = {
		33071: THREE.ClampToEdgeWrapping,
		33648: THREE.MirroredRepeatWrapping,
		10497: THREE.RepeatWrapping
	};
	const WEBGL_TYPE_SIZES = {
		'SCALAR': 1,
		'VEC2': 2,
		'VEC3': 3,
		'VEC4': 4,
		'MAT2': 4,
		'MAT3': 9,
		'MAT4': 16
	};
	const ATTRIBUTES = {
		POSITION: 'position',
		NORMAL: 'normal',
		TANGENT: 'tangent',
		TEXCOORD_0: 'uv',
		TEXCOORD_1: 'uv2',
		COLOR_0: 'color',
		WEIGHTS_0: 'skinWeight',
		JOINTS_0: 'skinIndex'
	};
	const PATH_PROPERTIES = {
		scale: 'scale',
		translation: 'position',
		rotation: 'quaternion',
		weights: 'morphTargetInfluences'
	};
	const INTERPOLATION = {
		CUBICSPLINE: undefined,
		// We use a custom interpolant (GLTFCubicSplineInterpolation) for CUBICSPLINE tracks. Each
		// keyframe track will be initialized with a default interpolation type, then modified.
		LINEAR: THREE.InterpolateLinear,
		STEP: THREE.InterpolateDiscrete
	};
	const ALPHA_MODES = {
		OPAQUE: 'OPAQUE',
		MASK: 'MASK',
		BLEND: 'BLEND'
	};
	/* UTILITY FUNCTIONS */

	function resolveURL( url, path ) {

		// Invalid URL
		if ( typeof url !== 'string' || url === '' ) return ''; // Host Relative URL

		if ( /^https?:\/\//i.test( path ) && /^\//.test( url ) ) {

			path = path.replace( /(^https?:\/\/[^\/]+).*/i, '$1' );

		} // Absolute URL http://,https://,//


		if ( /^(https?:)?\/\//i.test( url ) ) return url; // Data URI

		if ( /^data:.*,.*$/i.test( url ) ) return url; // Blob URL

		if ( /^blob:.*$/i.test( url ) ) return url; // Relative URL

		return path + url;

	}
	/**
	 * Specification: https://github.com/KhronosGroup/glTF/blob/master/specification/2.0/README.md#default-material
	 */


	function createDefaultMaterial( cache ) {

		if ( cache[ 'DefaultMaterial' ] === undefined ) {

			cache[ 'DefaultMaterial' ] = new THREE.MeshStandardMaterial( {
				color: 0xFFFFFF,
				emissive: 0x000000,
				metalness: 1,
				roughness: 1,
				transparent: false,
				depthTest: true,
				side: THREE.FrontSide
			} );

		}

		return cache[ 'DefaultMaterial' ];

	}

	function addUnknownExtensionsToUserData( knownExtensions, object, objectDef ) {

		// Add unknown glTF extensions to an object's userData.
		for ( const name in objectDef.extensions ) {

			if ( knownExtensions[ name ] === undefined ) {

				object.userData.gltfExtensions = object.userData.gltfExtensions || {};
				object.userData.gltfExtensions[ name ] = objectDef.extensions[ name ];

			}

		}

	}
	/**
	 * @param {Object3D|Material|BufferGeometry} object
	 * @param {GLTF.definition} gltfDef
	 */


	function assignExtrasToUserData( object, gltfDef ) {

		if ( gltfDef.extras !== undefined ) {

			if ( typeof gltfDef.extras === 'object' ) {

				Object.assign( object.userData, gltfDef.extras );

			} else {

				console.warn( 'THREE.GLTFLoader: Ignoring primitive type .extras, ' + gltfDef.extras );

			}

		}

	}
	/**
	 * Specification: https://github.com/KhronosGroup/glTF/blob/master/specification/2.0/README.md#morph-targets
	 *
	 * @param {BufferGeometry} geometry
	 * @param {Array<GLTF.Target>} targets
	 * @param {GLTFParser} parser
	 * @return {Promise<BufferGeometry>}
	 */


	function addMorphTargets( geometry, targets, parser ) {

		let hasMorphPosition = false;
		let hasMorphNormal = false;

		for ( let i = 0, il = targets.length; i < il; i ++ ) {

			const target = targets[ i ];
			if ( target.POSITION !== undefined ) hasMorphPosition = true;
			if ( target.NORMAL !== undefined ) hasMorphNormal = true;
			if ( hasMorphPosition && hasMorphNormal ) break;

		}

		if ( ! hasMorphPosition && ! hasMorphNormal ) return Promise.resolve( geometry );
		const pendingPositionAccessors = [];
		const pendingNormalAccessors = [];

		for ( let i = 0, il = targets.length; i < il; i ++ ) {

			const target = targets[ i ];

			if ( hasMorphPosition ) {

				const pendingAccessor = target.POSITION !== undefined ? parser.getDependency( 'accessor', target.POSITION ) : geometry.attributes.position;
				pendingPositionAccessors.push( pendingAccessor );

			}

			if ( hasMorphNormal ) {

				const pendingAccessor = target.NORMAL !== undefined ? parser.getDependency( 'accessor', target.NORMAL ) : geometry.attributes.normal;
				pendingNormalAccessors.push( pendingAccessor );

			}

		}

		return Promise.all( [ Promise.all( pendingPositionAccessors ), Promise.all( pendingNormalAccessors ) ] ).then( function ( accessors ) {

			const morphPositions = accessors[ 0 ];
			const morphNormals = accessors[ 1 ];
			if ( hasMorphPosition ) geometry.morphAttributes.position = morphPositions;
			if ( hasMorphNormal ) geometry.morphAttributes.normal = morphNormals;
			geometry.morphTargetsRelative = true;
			return geometry;

		} );

	}
	/**
	 * @param {Mesh} mesh
	 * @param {GLTF.Mesh} meshDef
	 */


	function updateMorphTargets( mesh, meshDef ) {

		mesh.updateMorphTargets();

		if ( meshDef.weights !== undefined ) {

			for ( let i = 0, il = meshDef.weights.length; i < il; i ++ ) {

				mesh.morphTargetInfluences[ i ] = meshDef.weights[ i ];

			}

		} // .extras has user-defined data, so check that .extras.targetNames is an array.


		if ( meshDef.extras && Array.isArray( meshDef.extras.targetNames ) ) {

			const targetNames = meshDef.extras.targetNames;

			if ( mesh.morphTargetInfluences.length === targetNames.length ) {

				mesh.morphTargetDictionary = {};

				for ( let i = 0, il = targetNames.length; i < il; i ++ ) {

					mesh.morphTargetDictionary[ targetNames[ i ] ] = i;

				}

			} else {

				console.warn( 'THREE.GLTFLoader: Invalid extras.targetNames length. Ignoring names.' );

			}

		}

	}

	function createPrimitiveKey( primitiveDef ) {

		const dracoExtension = primitiveDef.extensions && primitiveDef.extensions[ EXTENSIONS.KHR_DRACO_MESH_COMPRESSION ];
		let geometryKey;

		if ( dracoExtension ) {

			geometryKey = 'draco:' + dracoExtension.bufferView + ':' + dracoExtension.indices + ':' + createAttributesKey( dracoExtension.attributes );

		} else {

			geometryKey = primitiveDef.indices + ':' + createAttributesKey( primitiveDef.attributes ) + ':' + primitiveDef.mode;

		}

		return geometryKey;

	}

	function createAttributesKey( attributes ) {

		let attributesKey = '';
		const keys = Object.keys( attributes ).sort();

		for ( let i = 0, il = keys.length; i < il; i ++ ) {

			attributesKey += keys[ i ] + ':' + attributes[ keys[ i ] ] + ';';

		}

		return attributesKey;

	}

	function getNormalizedComponentScale( constructor ) {

		// Reference:
		// https://github.com/KhronosGroup/glTF/tree/master/extensions/2.0/Khronos/KHR_mesh_quantization#encoding-quantized-data
		switch ( constructor ) {

			case Int8Array:
				return 1 / 127;

			case Uint8Array:
				return 1 / 255;

			case Int16Array:
				return 1 / 32767;

			case Uint16Array:
				return 1 / 65535;

			default:
				throw new Error( 'THREE.GLTFLoader: Unsupported normalized accessor component type.' );

		}

	}
	/* GLTF PARSER */


	class GLTFParser {

		constructor( json = {}, options = {} ) {

			this.json = json;
			this.extensions = {};
			this.plugins = {};
			this.options = options; // loader object cache

			this.cache = new GLTFRegistry(); // associations between Three.js objects and glTF elements

			this.associations = new Map(); // THREE.BufferGeometry caching

			this.primitiveCache = {}; // THREE.Object3D instance caches

			this.meshCache = {
				refs: {},
				uses: {}
			};
			this.cameraCache = {
				refs: {},
				uses: {}
			};
			this.lightCache = {
				refs: {},
				uses: {}
			}; // Track node names, to ensure no duplicates

			this.nodeNamesUsed = {}; // Use an THREE.ImageBitmapLoader if imageBitmaps are supported. Moves much of the
			// expensive work of uploading a texture to the GPU off the main thread.

			if ( typeof createImageBitmap !== 'undefined' && /Firefox/.test( navigator.userAgent ) === false ) {

				this.textureLoader = new THREE.ImageBitmapLoader( this.options.manager );

			} else {

				this.textureLoader = new THREE.TextureLoader( this.options.manager );

			}

			this.textureLoader.setCrossOrigin( this.options.crossOrigin );
			this.textureLoader.setRequestHeader( this.options.requestHeader );
			this.fileLoader = new THREE.FileLoader( this.options.manager );
			this.fileLoader.setResponseType( 'arraybuffer' );

			if ( this.options.crossOrigin === 'use-credentials' ) {

				this.fileLoader.setWithCredentials( true );

			}

		}

		setExtensions( extensions ) {

			this.extensions = extensions;

		}

		setPlugins( plugins ) {

			this.plugins = plugins;

		}

		parse( onLoad, onError ) {

			const parser = this;
			const json = this.json;
			const extensions = this.extensions; // Clear the loader cache

			this.cache.removeAll(); // Mark the special nodes/meshes in json for efficient parse

			this._invokeAll( function ( ext ) {

				return ext._markDefs && ext._markDefs();

			} );

			Promise.all( this._invokeAll( function ( ext ) {

				return ext.beforeRoot && ext.beforeRoot();

			} ) ).then( function () {

				return Promise.all( [ parser.getDependencies( 'scene' ), parser.getDependencies( 'animation' ), parser.getDependencies( 'camera' ) ] );

			} ).then( function ( dependencies ) {

				const result = {
					scene: dependencies[ 0 ][ json.scene || 0 ],
					scenes: dependencies[ 0 ],
					animations: dependencies[ 1 ],
					cameras: dependencies[ 2 ],
					asset: json.asset,
					parser: parser,
					userData: {}
				};
				addUnknownExtensionsToUserData( extensions, result, json );
				assignExtrasToUserData( result, json );
				Promise.all( parser._invokeAll( function ( ext ) {

					return ext.afterRoot && ext.afterRoot( result );

				} ) ).then( function () {

					onLoad( result );

				} );

			} ).catch( onError );

		}
		/**
   * Marks the special nodes/meshes in json for efficient parse.
   */


		_markDefs() {

			const nodeDefs = this.json.nodes || [];
			const skinDefs = this.json.skins || [];
			const meshDefs = this.json.meshes || []; // Nothing in the node definition indicates whether it is a THREE.Bone or an
			// THREE.Object3D. Use the skins' joint references to mark bones.

			for ( let skinIndex = 0, skinLength = skinDefs.length; skinIndex < skinLength; skinIndex ++ ) {

				const joints = skinDefs[ skinIndex ].joints;

				for ( let i = 0, il = joints.length; i < il; i ++ ) {

					nodeDefs[ joints[ i ] ].isBone = true;

				}

			} // Iterate over all nodes, marking references to shared resources,
			// as well as skeleton joints.


			for ( let nodeIndex = 0, nodeLength = nodeDefs.length; nodeIndex < nodeLength; nodeIndex ++ ) {

				const nodeDef = nodeDefs[ nodeIndex ];

				if ( nodeDef.mesh !== undefined ) {

					this._addNodeRef( this.meshCache, nodeDef.mesh ); // Nothing in the mesh definition indicates whether it is
					// a THREE.SkinnedMesh or THREE.Mesh. Use the node's mesh reference
					// to mark THREE.SkinnedMesh if node has skin.


					if ( nodeDef.skin !== undefined ) {

						meshDefs[ nodeDef.mesh ].isSkinnedMesh = true;

					}

				}

				if ( nodeDef.camera !== undefined ) {

					this._addNodeRef( this.cameraCache, nodeDef.camera );

				}

			}

		}
		/**
   * Counts references to shared node / THREE.Object3D resources. These resources
   * can be reused, or "instantiated", at multiple nodes in the scene
   * hierarchy. THREE.Mesh, Camera, and Light instances are instantiated and must
   * be marked. Non-scenegraph resources (like Materials, Geometries, and
   * Textures) can be reused directly and are not marked here.
   *
   * Example: CesiumMilkTruck sample model reuses "Wheel" meshes.
   */


		_addNodeRef( cache, index ) {

			if ( index === undefined ) return;

			if ( cache.refs[ index ] === undefined ) {

				cache.refs[ index ] = cache.uses[ index ] = 0;

			}

			cache.refs[ index ] ++;

		}
		/** Returns a reference to a shared resource, cloning it if necessary. */


		_getNodeRef( cache, index, object ) {

			if ( cache.refs[ index ] <= 1 ) return object;
			const ref = object.clone();
			ref.name += '_instance_' + cache.uses[ index ] ++;
			return ref;

		}

		_invokeOne( func ) {

			const extensions = Object.values( this.plugins );
			extensions.push( this );

			for ( let i = 0; i < extensions.length; i ++ ) {

				const result = func( extensions[ i ] );
				if ( result ) return result;

			}

			return null;

		}

		_invokeAll( func ) {

			const extensions = Object.values( this.plugins );
			extensions.unshift( this );
			const pending = [];

			for ( let i = 0; i < extensions.length; i ++ ) {

				const result = func( extensions[ i ] );
				if ( result ) pending.push( result );

			}

			return pending;

		}
		/**
   * Requests the specified dependency asynchronously, with caching.
   * @param {string} type
   * @param {number} index
   * @return {Promise<Object3D|Material|THREE.Texture|AnimationClip|ArrayBuffer|Object>}
   */


		getDependency( type, index ) {

			const cacheKey = type + ':' + index;
			let dependency = this.cache.get( cacheKey );

			if ( ! dependency ) {

				switch ( type ) {

					case 'scene':
						dependency = this.loadScene( index );
						break;

					case 'node':
						dependency = this.loadNode( index );
						break;

					case 'mesh':
						dependency = this._invokeOne( function ( ext ) {

							return ext.loadMesh && ext.loadMesh( index );

						} );
						break;

					case 'accessor':
						dependency = this.loadAccessor( index );
						break;

					case 'bufferView':
						dependency = this._invokeOne( function ( ext ) {

							return ext.loadBufferView && ext.loadBufferView( index );

						} );
						break;

					case 'buffer':
						dependency = this.loadBuffer( index );
						break;

					case 'material':
						dependency = this._invokeOne( function ( ext ) {

							return ext.loadMaterial && ext.loadMaterial( index );

						} );
						break;

					case 'texture':
						dependency = this._invokeOne( function ( ext ) {

							return ext.loadTexture && ext.loadTexture( index );

						} );
						break;

					case 'skin':
						dependency = this.loadSkin( index );
						break;

					case 'animation':
						dependency = this.loadAnimation( index );
						break;

					case 'camera':
						dependency = this.loadCamera( index );
						break;

					default:
						throw new Error( 'Unknown type: ' + type );

				}

				this.cache.add( cacheKey, dependency );

			}

			return dependency;

		}
		/**
   * Requests all dependencies of the specified type asynchronously, with caching.
   * @param {string} type
   * @return {Promise<Array<Object>>}
   */


		getDependencies( type ) {

			let dependencies = this.cache.get( type );

			if ( ! dependencies ) {

				const parser = this;
				const defs = this.json[ type + ( type === 'mesh' ? 'es' : 's' ) ] || [];
				dependencies = Promise.all( defs.map( function ( def, index ) {

					return parser.getDependency( type, index );

				} ) );
				this.cache.add( type, dependencies );

			}

			return dependencies;

		}
		/**
   * Specification: https://github.com/KhronosGroup/glTF/blob/master/specification/2.0/README.md#buffers-and-buffer-views
   * @param {number} bufferIndex
   * @return {Promise<ArrayBuffer>}
   */


		loadBuffer( bufferIndex ) {

			const bufferDef = this.json.buffers[ bufferIndex ];
			const loader = this.fileLoader;

			if ( bufferDef.type && bufferDef.type !== 'arraybuffer' ) {

				throw new Error( 'THREE.GLTFLoader: ' + bufferDef.type + ' buffer type is not supported.' );

			} // If present, GLB container is required to be the first buffer.


			if ( bufferDef.uri === undefined && bufferIndex === 0 ) {

				return Promise.resolve( this.extensions[ EXTENSIONS.KHR_BINARY_GLTF ].body );

			}

			const options = this.options;
			return new Promise( function ( resolve, reject ) {

				loader.load( resolveURL( bufferDef.uri, options.path ), resolve, undefined, function () {

					reject( new Error( 'THREE.GLTFLoader: Failed to load buffer "' + bufferDef.uri + '".' ) );

				} );

			} );

		}
		/**
   * Specification: https://github.com/KhronosGroup/glTF/blob/master/specification/2.0/README.md#buffers-and-buffer-views
   * @param {number} bufferViewIndex
   * @return {Promise<ArrayBuffer>}
   */


		loadBufferView( bufferViewIndex ) {

			const bufferViewDef = this.json.bufferViews[ bufferViewIndex ];
			return this.getDependency( 'buffer', bufferViewDef.buffer ).then( function ( buffer ) {

				const byteLength = bufferViewDef.byteLength || 0;
				const byteOffset = bufferViewDef.byteOffset || 0;
				return buffer.slice( byteOffset, byteOffset + byteLength );

			} );

		}
		/**
   * Specification: https://github.com/KhronosGroup/glTF/blob/master/specification/2.0/README.md#accessors
   * @param {number} accessorIndex
   * @return {Promise<BufferAttribute|InterleavedBufferAttribute>}
   */


		loadAccessor( accessorIndex ) {

			const parser = this;
			const json = this.json;
			const accessorDef = this.json.accessors[ accessorIndex ];

			if ( accessorDef.bufferView === undefined && accessorDef.sparse === undefined ) {

				// Ignore empty accessors, which may be used to declare runtime
				// information about attributes coming from another source (e.g. Draco
				// compression extension).
				return Promise.resolve( null );

			}

			const pendingBufferViews = [];

			if ( accessorDef.bufferView !== undefined ) {

				pendingBufferViews.push( this.getDependency( 'bufferView', accessorDef.bufferView ) );

			} else {

				pendingBufferViews.push( null );

			}

			if ( accessorDef.sparse !== undefined ) {

				pendingBufferViews.push( this.getDependency( 'bufferView', accessorDef.sparse.indices.bufferView ) );
				pendingBufferViews.push( this.getDependency( 'bufferView', accessorDef.sparse.values.bufferView ) );

			}

			return Promise.all( pendingBufferViews ).then( function ( bufferViews ) {

				const bufferView = bufferViews[ 0 ];
				const itemSize = WEBGL_TYPE_SIZES[ accessorDef.type ];
				const TypedArray = WEBGL_COMPONENT_TYPES[ accessorDef.componentType ]; // For VEC3: itemSize is 3, elementBytes is 4, itemBytes is 12.

				const elementBytes = TypedArray.BYTES_PER_ELEMENT;
				const itemBytes = elementBytes * itemSize;
				const byteOffset = accessorDef.byteOffset || 0;
				const byteStride = accessorDef.bufferView !== undefined ? json.bufferViews[ accessorDef.bufferView ].byteStride : undefined;
				const normalized = accessorDef.normalized === true;
				let array, bufferAttribute; // The buffer is not interleaved if the stride is the item size in bytes.

				if ( byteStride && byteStride !== itemBytes ) {

					// Each "slice" of the buffer, as defined by 'count' elements of 'byteStride' bytes, gets its own THREE.InterleavedBuffer
					// This makes sure that IBA.count reflects accessor.count properly
					const ibSlice = Math.floor( byteOffset / byteStride );
					const ibCacheKey = 'InterleavedBuffer:' + accessorDef.bufferView + ':' + accessorDef.componentType + ':' + ibSlice + ':' + accessorDef.count;
					let ib = parser.cache.get( ibCacheKey );

					if ( ! ib ) {

						array = new TypedArray( bufferView, ibSlice * byteStride, accessorDef.count * byteStride / elementBytes ); // Integer parameters to IB/IBA are in array elements, not bytes.

						ib = new THREE.InterleavedBuffer( array, byteStride / elementBytes );
						parser.cache.add( ibCacheKey, ib );

					}

					bufferAttribute = new THREE.InterleavedBufferAttribute( ib, itemSize, byteOffset % byteStride / elementBytes, normalized );

				} else {

					if ( bufferView === null ) {

						array = new TypedArray( accessorDef.count * itemSize );

					} else {

						array = new TypedArray( bufferView, byteOffset, accessorDef.count * itemSize );

					}

					bufferAttribute = new THREE.BufferAttribute( array, itemSize, normalized );

				} // https://github.com/KhronosGroup/glTF/blob/master/specification/2.0/README.md#sparse-accessors


				if ( accessorDef.sparse !== undefined ) {

					const itemSizeIndices = WEBGL_TYPE_SIZES.SCALAR;
					const TypedArrayIndices = WEBGL_COMPONENT_TYPES[ accessorDef.sparse.indices.componentType ];
					const byteOffsetIndices = accessorDef.sparse.indices.byteOffset || 0;
					const byteOffsetValues = accessorDef.sparse.values.byteOffset || 0;
					const sparseIndices = new TypedArrayIndices( bufferViews[ 1 ], byteOffsetIndices, accessorDef.sparse.count * itemSizeIndices );
					const sparseValues = new TypedArray( bufferViews[ 2 ], byteOffsetValues, accessorDef.sparse.count * itemSize );

					if ( bufferView !== null ) {

						// Avoid modifying the original ArrayBuffer, if the bufferView wasn't initialized with zeroes.
						bufferAttribute = new THREE.BufferAttribute( bufferAttribute.array.slice(), bufferAttribute.itemSize, bufferAttribute.normalized );

					}

					for ( let i = 0, il = sparseIndices.length; i < il; i ++ ) {

						const index = sparseIndices[ i ];
						bufferAttribute.setX( index, sparseValues[ i * itemSize ] );
						if ( itemSize >= 2 ) bufferAttribute.setY( index, sparseValues[ i * itemSize + 1 ] );
						if ( itemSize >= 3 ) bufferAttribute.setZ( index, sparseValues[ i * itemSize + 2 ] );
						if ( itemSize >= 4 ) bufferAttribute.setW( index, sparseValues[ i * itemSize + 3 ] );
						if ( itemSize >= 5 ) throw new Error( 'THREE.GLTFLoader: Unsupported itemSize in sparse THREE.BufferAttribute.' );

					}

				}

				return bufferAttribute;

			} );

		}
		/**
   * Specification: https://github.com/KhronosGroup/glTF/tree/master/specification/2.0#textures
   * @param {number} textureIndex
   * @return {Promise<THREE.Texture>}
   */


		loadTexture( textureIndex ) {

			const json = this.json;
			const options = this.options;
			const textureDef = json.textures[ textureIndex ];
			const source = json.images[ textureDef.source ];
			let loader = this.textureLoader;

			if ( source.uri ) {

				const handler = options.manager.getHandler( source.uri );
				if ( handler !== null ) loader = handler;

			}

			return this.loadTextureImage( textureIndex, source, loader );

		}

		loadTextureImage( textureIndex, source, loader ) {

			const parser = this;
			const json = this.json;
			const options = this.options;
			const textureDef = json.textures[ textureIndex ];
			const URL = self.URL || self.webkitURL;
			let sourceURI = source.uri;
			let isObjectURL = false;
			let hasAlpha = true;
			if ( source.mimeType === 'image/jpeg' ) hasAlpha = false;

			if ( source.bufferView !== undefined ) {

				// Load binary image data from bufferView, if provided.
				sourceURI = parser.getDependency( 'bufferView', source.bufferView ).then( function ( bufferView ) {

					if ( source.mimeType === 'image/png' ) {

						// Inspect the PNG 'IHDR' chunk to determine whether the image could have an
						// alpha channel. This check is conservative — the image could have an alpha
						// channel with all values == 1, and the indexed type (colorType == 3) only
						// sometimes contains alpha.
						//
						// https://en.wikipedia.org/wiki/Portable_Network_Graphics#File_header
						const colorType = new DataView( bufferView, 25, 1 ).getUint8( 0, false );
						hasAlpha = colorType === 6 || colorType === 4 || colorType === 3;

					}

					isObjectURL = true;
					const blob = new Blob( [ bufferView ], {
						type: source.mimeType
					} );
					sourceURI = URL.createObjectURL( blob );
					return sourceURI;

				} );

			} else if ( source.uri === undefined ) {

				throw new Error( 'THREE.GLTFLoader: Image ' + textureIndex + ' is missing URI and bufferView' );

			}

			return Promise.resolve( sourceURI ).then( function ( sourceURI ) {

				return new Promise( function ( resolve, reject ) {

					let onLoad = resolve;

					if ( loader.isImageBitmapLoader === true ) {

						onLoad = function ( imageBitmap ) {

							resolve( new THREE.CanvasTexture( imageBitmap ) );

						};

					}

					loader.load( resolveURL( sourceURI, options.path ), onLoad, undefined, reject );

				} );

			} ).then( function ( texture ) {

				// Clean up resources and configure Texture.
				if ( isObjectURL === true ) {

					URL.revokeObjectURL( sourceURI );

				}

				texture.flipY = false;
				if ( textureDef.name ) texture.name = textureDef.name; // When there is definitely no alpha channel in the texture, set THREE.RGBFormat to save space.

				if ( ! hasAlpha ) texture.format = THREE.RGBFormat;
				const samplers = json.samplers || {};
				const sampler = samplers[ textureDef.sampler ] || {};
				texture.magFilter = WEBGL_FILTERS[ sampler.magFilter ] || THREE.LinearFilter;
				texture.minFilter = WEBGL_FILTERS[ sampler.minFilter ] || THREE.LinearMipmapLinearFilter;
				texture.wrapS = WEBGL_WRAPPINGS[ sampler.wrapS ] || THREE.RepeatWrapping;
				texture.wrapT = WEBGL_WRAPPINGS[ sampler.wrapT ] || THREE.RepeatWrapping;
				parser.associations.set( texture, {
					type: 'textures',
					index: textureIndex
				} );
				return texture;

			} );

		}
		/**
   * Asynchronously assigns a texture to the given material parameters.
   * @param {Object} materialParams
   * @param {string} mapName
   * @param {Object} mapDef
   * @return {Promise}
   */


		assignTexture( materialParams, mapName, mapDef ) {

			const parser = this;
			return this.getDependency( 'texture', mapDef.index ).then( function ( texture ) {

				// Materials sample aoMap from UV set 1 and other maps from UV set 0 - this can't be configured
				// However, we will copy UV set 0 to UV set 1 on demand for aoMap
				if ( mapDef.texCoord !== undefined && mapDef.texCoord != 0 && ! ( mapName === 'aoMap' && mapDef.texCoord == 1 ) ) {

					console.warn( 'THREE.GLTFLoader: Custom UV set ' + mapDef.texCoord + ' for texture ' + mapName + ' not yet supported.' );

				}

				if ( parser.extensions[ EXTENSIONS.KHR_TEXTURE_TRANSFORM ] ) {

					const transform = mapDef.extensions !== undefined ? mapDef.extensions[ EXTENSIONS.KHR_TEXTURE_TRANSFORM ] : undefined;

					if ( transform ) {

						const gltfReference = parser.associations.get( texture );
						texture = parser.extensions[ EXTENSIONS.KHR_TEXTURE_TRANSFORM ].extendTexture( texture, transform );
						parser.associations.set( texture, gltfReference );

					}

				}

				materialParams[ mapName ] = texture;

			} );

		}
		/**
   * Assigns final material to a THREE.Mesh, THREE.Line, or THREE.Points instance. The instance
   * already has a material (generated from the glTF material options alone)
   * but reuse of the same glTF material may require multiple threejs materials
   * to accommodate different primitive types, defines, etc. New materials will
   * be created if necessary, and reused from a cache.
   * @param  {Object3D} mesh THREE.Mesh, THREE.Line, or THREE.Points instance.
   */


		assignFinalMaterial( mesh ) {

			const geometry = mesh.geometry;
			let material = mesh.material;
			const useVertexTangents = geometry.attributes.tangent !== undefined;
			const useVertexColors = geometry.attributes.color !== undefined;
			const useFlatShading = geometry.attributes.normal === undefined;
			const useSkinning = mesh.isSkinnedMesh === true;
			const useMorphTargets = Object.keys( geometry.morphAttributes ).length > 0;
			const useMorphNormals = useMorphTargets && geometry.morphAttributes.normal !== undefined;

			if ( mesh.isPoints ) {

				const cacheKey = 'PointsMaterial:' + material.uuid;
				let pointsMaterial = this.cache.get( cacheKey );

				if ( ! pointsMaterial ) {

					pointsMaterial = new THREE.PointsMaterial();
					THREE.Material.prototype.copy.call( pointsMaterial, material );
					pointsMaterial.color.copy( material.color );
					pointsMaterial.map = material.map;
					pointsMaterial.sizeAttenuation = false; // glTF spec says points should be 1px

					this.cache.add( cacheKey, pointsMaterial );

				}

				material = pointsMaterial;

			} else if ( mesh.isLine ) {

				const cacheKey = 'LineBasicMaterial:' + material.uuid;
				let lineMaterial = this.cache.get( cacheKey );

				if ( ! lineMaterial ) {

					lineMaterial = new THREE.LineBasicMaterial();
					THREE.Material.prototype.copy.call( lineMaterial, material );
					lineMaterial.color.copy( material.color );
					this.cache.add( cacheKey, lineMaterial );

				}

				material = lineMaterial;

			} // Clone the material if it will be modified


			if ( useVertexTangents || useVertexColors || useFlatShading || useSkinning || useMorphTargets ) {

				let cacheKey = 'ClonedMaterial:' + material.uuid + ':';
				if ( material.isGLTFSpecularGlossinessMaterial ) cacheKey += 'specular-glossiness:';
				if ( useSkinning ) cacheKey += 'skinning:';
				if ( useVertexTangents ) cacheKey += 'vertex-tangents:';
				if ( useVertexColors ) cacheKey += 'vertex-colors:';
				if ( useFlatShading ) cacheKey += 'flat-shading:';
				if ( useMorphTargets ) cacheKey += 'morph-targets:';
				if ( useMorphNormals ) cacheKey += 'morph-normals:';
				let cachedMaterial = this.cache.get( cacheKey );

				if ( ! cachedMaterial ) {

					cachedMaterial = material.clone();
					if ( useSkinning ) cachedMaterial.skinning = true;
					if ( useVertexColors ) cachedMaterial.vertexColors = true;
					if ( useFlatShading ) cachedMaterial.flatShading = true;
					if ( useMorphTargets ) cachedMaterial.morphTargets = true;
					if ( useMorphNormals ) cachedMaterial.morphNormals = true;

					if ( useVertexTangents ) {

						cachedMaterial.vertexTangents = true; // https://github.com/mrdoob/three.js/issues/11438#issuecomment-507003995

						if ( cachedMaterial.normalScale ) cachedMaterial.normalScale.y *= - 1;
						if ( cachedMaterial.clearcoatNormalScale ) cachedMaterial.clearcoatNormalScale.y *= - 1;

					}

					this.cache.add( cacheKey, cachedMaterial );
					this.associations.set( cachedMaterial, this.associations.get( material ) );

				}

				material = cachedMaterial;

			} // workarounds for mesh and geometry


			if ( material.aoMap && geometry.attributes.uv2 === undefined && geometry.attributes.uv !== undefined ) {

				geometry.setAttribute( 'uv2', geometry.attributes.uv );

			}

			mesh.material = material;

		}

		getMaterialType( ) {

			return THREE.MeshStandardMaterial;

		}
		/**
   * Specification: https://github.com/KhronosGroup/glTF/blob/master/specification/2.0/README.md#materials
   * @param {number} materialIndex
   * @return {Promise<Material>}
   */


		loadMaterial( materialIndex ) {

			const parser = this;
			const json = this.json;
			const extensions = this.extensions;
			const materialDef = json.materials[ materialIndex ];
			let materialType;
			const materialParams = {};
			const materialExtensions = materialDef.extensions || {};
			const pending = [];

			if ( materialExtensions[ EXTENSIONS.KHR_MATERIALS_PBR_SPECULAR_GLOSSINESS ] ) {

				const sgExtension = extensions[ EXTENSIONS.KHR_MATERIALS_PBR_SPECULAR_GLOSSINESS ];
				materialType = sgExtension.getMaterialType();
				pending.push( sgExtension.extendParams( materialParams, materialDef, parser ) );

			} else if ( materialExtensions[ EXTENSIONS.KHR_MATERIALS_UNLIT ] ) {

				const kmuExtension = extensions[ EXTENSIONS.KHR_MATERIALS_UNLIT ];
				materialType = kmuExtension.getMaterialType();
				pending.push( kmuExtension.extendParams( materialParams, materialDef, parser ) );

			} else {

				// Specification:
				// https://github.com/KhronosGroup/glTF/tree/master/specification/2.0#metallic-roughness-material
				const metallicRoughness = materialDef.pbrMetallicRoughness || {};
				materialParams.color = new THREE.Color( 1.0, 1.0, 1.0 );
				materialParams.opacity = 1.0;

				if ( Array.isArray( metallicRoughness.baseColorFactor ) ) {

					const array = metallicRoughness.baseColorFactor;
					materialParams.color.fromArray( array );
					materialParams.opacity = array[ 3 ];

				}

				if ( metallicRoughness.baseColorTexture !== undefined ) {

					pending.push( parser.assignTexture( materialParams, 'map', metallicRoughness.baseColorTexture ) );

				}

				materialParams.metalness = metallicRoughness.metallicFactor !== undefined ? metallicRoughness.metallicFactor : 1.0;
				materialParams.roughness = metallicRoughness.roughnessFactor !== undefined ? metallicRoughness.roughnessFactor : 1.0;

				if ( metallicRoughness.metallicRoughnessTexture !== undefined ) {

					pending.push( parser.assignTexture( materialParams, 'metalnessMap', metallicRoughness.metallicRoughnessTexture ) );
					pending.push( parser.assignTexture( materialParams, 'roughnessMap', metallicRoughness.metallicRoughnessTexture ) );

				}

				materialType = this._invokeOne( function ( ext ) {

					return ext.getMaterialType && ext.getMaterialType( materialIndex );

				} );
				pending.push( Promise.all( this._invokeAll( function ( ext ) {

					return ext.extendMaterialParams && ext.extendMaterialParams( materialIndex, materialParams );

				} ) ) );

			}

			if ( materialDef.doubleSided === true ) {

				materialParams.side = THREE.DoubleSide;

			}

			const alphaMode = materialDef.alphaMode || ALPHA_MODES.OPAQUE;

			if ( alphaMode === ALPHA_MODES.BLEND ) {

				materialParams.transparent = true; // See: https://github.com/mrdoob/three.js/issues/17706

				materialParams.depthWrite = false;

			} else {

				materialParams.transparent = false;

				if ( alphaMode === ALPHA_MODES.MASK ) {

					materialParams.alphaTest = materialDef.alphaCutoff !== undefined ? materialDef.alphaCutoff : 0.5;

				}

			}

			if ( materialDef.normalTexture !== undefined && materialType !== THREE.MeshBasicMaterial ) {

				pending.push( parser.assignTexture( materialParams, 'normalMap', materialDef.normalTexture ) ); // https://github.com/mrdoob/three.js/issues/11438#issuecomment-507003995

				materialParams.normalScale = new THREE.Vector2( 1, - 1 );

				if ( materialDef.normalTexture.scale !== undefined ) {

					materialParams.normalScale.set( materialDef.normalTexture.scale, - materialDef.normalTexture.scale );

				}

			}

			if ( materialDef.occlusionTexture !== undefined && materialType !== THREE.MeshBasicMaterial ) {

				pending.push( parser.assignTexture( materialParams, 'aoMap', materialDef.occlusionTexture ) );

				if ( materialDef.occlusionTexture.strength !== undefined ) {

					materialParams.aoMapIntensity = materialDef.occlusionTexture.strength;

				}

			}

			if ( materialDef.emissiveFactor !== undefined && materialType !== THREE.MeshBasicMaterial ) {

				materialParams.emissive = new THREE.Color().fromArray( materialDef.emissiveFactor );

			}

			if ( materialDef.emissiveTexture !== undefined && materialType !== THREE.MeshBasicMaterial ) {

				pending.push( parser.assignTexture( materialParams, 'emissiveMap', materialDef.emissiveTexture ) );

			}

			return Promise.all( pending ).then( function () {

				let material;

				if ( materialType === GLTFMeshStandardSGMaterial ) {

					material = extensions[ EXTENSIONS.KHR_MATERIALS_PBR_SPECULAR_GLOSSINESS ].createMaterial( materialParams );

				} else {

					material = new materialType( materialParams );

				}

				if ( materialDef.name ) material.name = materialDef.name; // baseColorTexture, emissiveTexture, and specularGlossinessTexture use sRGB encoding.

				if ( material.map ) material.map.encoding = THREE.sRGBEncoding;
				if ( material.emissiveMap ) material.emissiveMap.encoding = THREE.sRGBEncoding;
				assignExtrasToUserData( material, materialDef );
				parser.associations.set( material, {
					type: 'materials',
					index: materialIndex
				} );
				if ( materialDef.extensions ) addUnknownExtensionsToUserData( extensions, material, materialDef );
				return material;

			} );

		}
		/** When THREE.Object3D instances are targeted by animation, they need unique names. */


		createUniqueName( originalName ) {

			const sanitizedName = THREE.PropertyBinding.sanitizeNodeName( originalName || '' );
			let name = sanitizedName;

			for ( let i = 1; this.nodeNamesUsed[ name ]; ++ i ) {

				name = sanitizedName + '_' + i;

			}

			this.nodeNamesUsed[ name ] = true;
			return name;

		}
		/**
   * Specification: https://github.com/KhronosGroup/glTF/blob/master/specification/2.0/README.md#geometry
   *
   * Creates BufferGeometries from primitives.
   *
   * @param {Array<GLTF.Primitive>} primitives
   * @return {Promise<Array<BufferGeometry>>}
   */


		loadGeometries( primitives ) {

			const parser = this;
			const extensions = this.extensions;
			const cache = this.primitiveCache;

			function createDracoPrimitive( primitive ) {

				return extensions[ EXTENSIONS.KHR_DRACO_MESH_COMPRESSION ].decodePrimitive( primitive, parser ).then( function ( geometry ) {

					return addPrimitiveAttributes( geometry, primitive, parser );

				} );

			}

			const pending = [];

			for ( let i = 0, il = primitives.length; i < il; i ++ ) {

				const primitive = primitives[ i ];
				const cacheKey = createPrimitiveKey( primitive ); // See if we've already created this geometry

				const cached = cache[ cacheKey ];

				if ( cached ) {

					// Use the cached geometry if it exists
					pending.push( cached.promise );

				} else {

					let geometryPromise;

					if ( primitive.extensions && primitive.extensions[ EXTENSIONS.KHR_DRACO_MESH_COMPRESSION ] ) {

						// Use DRACO geometry if available
						geometryPromise = createDracoPrimitive( primitive );

					} else {

						// Otherwise create a new geometry
						geometryPromise = addPrimitiveAttributes( new THREE.BufferGeometry(), primitive, parser );

					} // Cache this geometry


					cache[ cacheKey ] = {
						primitive: primitive,
						promise: geometryPromise
					};
					pending.push( geometryPromise );

				}

			}

			return Promise.all( pending );

		}
		/**
   * Specification: https://github.com/KhronosGroup/glTF/blob/master/specification/2.0/README.md#meshes
   * @param {number} meshIndex
   * @return {Promise<Group|Mesh|SkinnedMesh>}
   */


		loadMesh( meshIndex ) {

			const parser = this;
			const json = this.json;
			const extensions = this.extensions;
			const meshDef = json.meshes[ meshIndex ];
			const primitives = meshDef.primitives;
			const pending = [];

			for ( let i = 0, il = primitives.length; i < il; i ++ ) {

				const material = primitives[ i ].material === undefined ? createDefaultMaterial( this.cache ) : this.getDependency( 'material', primitives[ i ].material );
				pending.push( material );

			}

			pending.push( parser.loadGeometries( primitives ) );
			return Promise.all( pending ).then( function ( results ) {

				const materials = results.slice( 0, results.length - 1 );
				const geometries = results[ results.length - 1 ];
				const meshes = [];

				for ( let i = 0, il = geometries.length; i < il; i ++ ) {

					const geometry = geometries[ i ];
					const primitive = primitives[ i ]; // 1. create THREE.Mesh

					let mesh;
					const material = materials[ i ];

					if ( primitive.mode === WEBGL_CONSTANTS.TRIANGLES || primitive.mode === WEBGL_CONSTANTS.TRIANGLE_STRIP || primitive.mode === WEBGL_CONSTANTS.TRIANGLE_FAN || primitive.mode === undefined ) {

						// .isSkinnedMesh isn't in glTF spec. See ._markDefs()
						mesh = meshDef.isSkinnedMesh === true ? new THREE.SkinnedMesh( geometry, material ) : new THREE.Mesh( geometry, material );

						if ( mesh.isSkinnedMesh === true && ! mesh.geometry.attributes.skinWeight.normalized ) {

							// we normalize floating point skin weight array to fix malformed assets (see #15319)
							// it's important to skip this for non-float32 data since normalizeSkinWeights assumes non-normalized inputs
							mesh.normalizeSkinWeights();

						}

						if ( primitive.mode === WEBGL_CONSTANTS.TRIANGLE_STRIP ) {

							mesh.geometry = toTrianglesDrawMode( mesh.geometry, THREE.TriangleStripDrawMode );

						} else if ( primitive.mode === WEBGL_CONSTANTS.TRIANGLE_FAN ) {

							mesh.geometry = toTrianglesDrawMode( mesh.geometry, THREE.TriangleFanDrawMode );

						}

					} else if ( primitive.mode === WEBGL_CONSTANTS.LINES ) {

						mesh = new THREE.LineSegments( geometry, material );

					} else if ( primitive.mode === WEBGL_CONSTANTS.LINE_STRIP ) {

						mesh = new THREE.Line( geometry, material );

					} else if ( primitive.mode === WEBGL_CONSTANTS.LINE_LOOP ) {

						mesh = new THREE.LineLoop( geometry, material );

					} else if ( primitive.mode === WEBGL_CONSTANTS.POINTS ) {

						mesh = new THREE.Points( geometry, material );

					} else {

						throw new Error( 'THREE.GLTFLoader: Primitive mode unsupported: ' + primitive.mode );

					}

					if ( Object.keys( mesh.geometry.morphAttributes ).length > 0 ) {

						updateMorphTargets( mesh, meshDef );

					}

					mesh.name = parser.createUniqueName( meshDef.name || 'mesh_' + meshIndex );
					assignExtrasToUserData( mesh, meshDef );
					if ( primitive.extensions ) addUnknownExtensionsToUserData( extensions, mesh, primitive );
					parser.assignFinalMaterial( mesh );
					meshes.push( mesh );

				}

				if ( meshes.length === 1 ) {

					return meshes[ 0 ];

				}

				const group = new THREE.Group();

				for ( let i = 0, il = meshes.length; i < il; i ++ ) {

					group.add( meshes[ i ] );

				}

				return group;

			} );

		}
		/**
   * Specification: https://github.com/KhronosGroup/glTF/tree/master/specification/2.0#cameras
   * @param {number} cameraIndex
   * @return {Promise<THREE.Camera>}
   */


		loadCamera( cameraIndex ) {

			let camera;
			const cameraDef = this.json.cameras[ cameraIndex ];
			const params = cameraDef[ cameraDef.type ];

			if ( ! params ) {

				console.warn( 'THREE.GLTFLoader: Missing camera parameters.' );
				return;

			}

			if ( cameraDef.type === 'perspective' ) {

				camera = new THREE.PerspectiveCamera( THREE.MathUtils.radToDeg( params.yfov ), params.aspectRatio || 1, params.znear || 1, params.zfar || 2e6 );

			} else if ( cameraDef.type === 'orthographic' ) {

				camera = new THREE.OrthographicCamera( - params.xmag, params.xmag, params.ymag, - params.ymag, params.znear, params.zfar );

			}

			if ( cameraDef.name ) camera.name = this.createUniqueName( cameraDef.name );
			assignExtrasToUserData( camera, cameraDef );
			return Promise.resolve( camera );

		}
		/**
   * Specification: https://github.com/KhronosGroup/glTF/tree/master/specification/2.0#skins
   * @param {number} skinIndex
   * @return {Promise<Object>}
   */


		loadSkin( skinIndex ) {

			const skinDef = this.json.skins[ skinIndex ];
			const skinEntry = {
				joints: skinDef.joints
			};

			if ( skinDef.inverseBindMatrices === undefined ) {

				return Promise.resolve( skinEntry );

			}

			return this.getDependency( 'accessor', skinDef.inverseBindMatrices ).then( function ( accessor ) {

				skinEntry.inverseBindMatrices = accessor;
				return skinEntry;

			} );

		}
		/**
   * Specification: https://github.com/KhronosGroup/glTF/tree/master/specification/2.0#animations
   * @param {number} animationIndex
   * @return {Promise<AnimationClip>}
   */


		loadAnimation( animationIndex ) {

			const json = this.json;
			const animationDef = json.animations[ animationIndex ];
			const pendingNodes = [];
			const pendingInputAccessors = [];
			const pendingOutputAccessors = [];
			const pendingSamplers = [];
			const pendingTargets = [];

			for ( let i = 0, il = animationDef.channels.length; i < il; i ++ ) {

				const channel = animationDef.channels[ i ];
				const sampler = animationDef.samplers[ channel.sampler ];
				const target = channel.target;
				const name = target.node !== undefined ? target.node : target.id; // NOTE: target.id is deprecated.

				const input = animationDef.parameters !== undefined ? animationDef.parameters[ sampler.input ] : sampler.input;
				const output = animationDef.parameters !== undefined ? animationDef.parameters[ sampler.output ] : sampler.output;
				pendingNodes.push( this.getDependency( 'node', name ) );
				pendingInputAccessors.push( this.getDependency( 'accessor', input ) );
				pendingOutputAccessors.push( this.getDependency( 'accessor', output ) );
				pendingSamplers.push( sampler );
				pendingTargets.push( target );

			}

			return Promise.all( [ Promise.all( pendingNodes ), Promise.all( pendingInputAccessors ), Promise.all( pendingOutputAccessors ), Promise.all( pendingSamplers ), Promise.all( pendingTargets ) ] ).then( function ( dependencies ) {

				const nodes = dependencies[ 0 ];
				const inputAccessors = dependencies[ 1 ];
				const outputAccessors = dependencies[ 2 ];
				const samplers = dependencies[ 3 ];
				const targets = dependencies[ 4 ];
				const tracks = [];

				for ( let i = 0, il = nodes.length; i < il; i ++ ) {

					const node = nodes[ i ];
					const inputAccessor = inputAccessors[ i ];
					const outputAccessor = outputAccessors[ i ];
					const sampler = samplers[ i ];
					const target = targets[ i ];
					if ( node === undefined ) continue;
					node.updateMatrix();
					node.matrixAutoUpdate = true;
					let TypedKeyframeTrack;

					switch ( PATH_PROPERTIES[ target.path ] ) {

						case PATH_PROPERTIES.weights:
							TypedKeyframeTrack = THREE.NumberKeyframeTrack;
							break;

						case PATH_PROPERTIES.rotation:
							TypedKeyframeTrack = THREE.QuaternionKeyframeTrack;
							break;

						case PATH_PROPERTIES.position:
						case PATH_PROPERTIES.scale:
						default:
							TypedKeyframeTrack = THREE.VectorKeyframeTrack;
							break;

					}

					const targetName = node.name ? node.name : node.uuid;
					const interpolation = sampler.interpolation !== undefined ? INTERPOLATION[ sampler.interpolation ] : THREE.InterpolateLinear;
					const targetNames = [];

					if ( PATH_PROPERTIES[ target.path ] === PATH_PROPERTIES.weights ) {

						// Node may be a THREE.Group (glTF mesh with several primitives) or a THREE.Mesh.
						node.traverse( function ( object ) {

							if ( object.isMesh === true && object.morphTargetInfluences ) {

								targetNames.push( object.name ? object.name : object.uuid );

							}

						} );

					} else {

						targetNames.push( targetName );

					}

					let outputArray = outputAccessor.array;

					if ( outputAccessor.normalized ) {

						const scale = getNormalizedComponentScale( outputArray.constructor );
						const scaled = new Float32Array( outputArray.length );

						for ( let j = 0, jl = outputArray.length; j < jl; j ++ ) {

							scaled[ j ] = outputArray[ j ] * scale;

						}

						outputArray = scaled;

					}

					for ( let j = 0, jl = targetNames.length; j < jl; j ++ ) {

						const track = new TypedKeyframeTrack( targetNames[ j ] + '.' + PATH_PROPERTIES[ target.path ], inputAccessor.array, outputArray, interpolation ); // Override interpolation with custom factory method.

						if ( sampler.interpolation === 'CUBICSPLINE' ) {

							track.createInterpolant = function InterpolantFactoryMethodGLTFCubicSpline( result ) {

								// A CUBICSPLINE keyframe in glTF has three output values for each input value,
								// representing inTangent, splineVertex, and outTangent. As a result, track.getValueSize()
								// must be divided by three to get the interpolant's sampleSize argument.
								return new GLTFCubicSplineInterpolant( this.times, this.values, this.getValueSize() / 3, result );

							}; // Mark as CUBICSPLINE. `track.getInterpolation()` doesn't support custom interpolants.


							track.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline = true;

						}

						tracks.push( track );

					}

				}

				const name = animationDef.name ? animationDef.name : 'animation_' + animationIndex;
				return new THREE.AnimationClip( name, undefined, tracks );

			} );

		}

		createNodeMesh( nodeIndex ) {

			const json = this.json;
			const parser = this;
			const nodeDef = json.nodes[ nodeIndex ];
			if ( nodeDef.mesh === undefined ) return null;
			return parser.getDependency( 'mesh', nodeDef.mesh ).then( function ( mesh ) {

				const node = parser._getNodeRef( parser.meshCache, nodeDef.mesh, mesh ); // if weights are provided on the node, override weights on the mesh.


				if ( nodeDef.weights !== undefined ) {

					node.traverse( function ( o ) {

						if ( ! o.isMesh ) return;

						for ( let i = 0, il = nodeDef.weights.length; i < il; i ++ ) {

							o.morphTargetInfluences[ i ] = nodeDef.weights[ i ];

						}

					} );

				}

				return node;

			} );

		}
		/**
   * Specification: https://github.com/KhronosGroup/glTF/tree/master/specification/2.0#nodes-and-hierarchy
   * @param {number} nodeIndex
   * @return {Promise<Object3D>}
   */


		loadNode( nodeIndex ) {

			const json = this.json;
			const extensions = this.extensions;
			const parser = this;
			const nodeDef = json.nodes[ nodeIndex ]; // reserve node's name before its dependencies, so the root has the intended name.

			const nodeName = nodeDef.name ? parser.createUniqueName( nodeDef.name ) : '';
			return function () {

				const pending = [];

				const meshPromise = parser._invokeOne( function ( ext ) {

					return ext.createNodeMesh && ext.createNodeMesh( nodeIndex );

				} );

				if ( meshPromise ) {

					pending.push( meshPromise );

				}

				if ( nodeDef.camera !== undefined ) {

					pending.push( parser.getDependency( 'camera', nodeDef.camera ).then( function ( camera ) {

						return parser._getNodeRef( parser.cameraCache, nodeDef.camera, camera );

					} ) );

				}

				parser._invokeAll( function ( ext ) {

					return ext.createNodeAttachment && ext.createNodeAttachment( nodeIndex );

				} ).forEach( function ( promise ) {

					pending.push( promise );

				} );

				return Promise.all( pending );

			}().then( function ( objects ) {

				let node; // .isBone isn't in glTF spec. See ._markDefs

				if ( nodeDef.isBone === true ) {

					node = new THREE.Bone();

				} else if ( objects.length > 1 ) {

					node = new THREE.Group();

				} else if ( objects.length === 1 ) {

					node = objects[ 0 ];

				} else {

					node = new THREE.Object3D();

				}

				if ( node !== objects[ 0 ] ) {

					for ( let i = 0, il = objects.length; i < il; i ++ ) {

						node.add( objects[ i ] );

					}

				}

				if ( nodeDef.name ) {

					node.userData.name = nodeDef.name;
					node.name = nodeName;

				}

				assignExtrasToUserData( node, nodeDef );
				if ( nodeDef.extensions ) addUnknownExtensionsToUserData( extensions, node, nodeDef );

				if ( nodeDef.matrix !== undefined ) {

					const matrix = new THREE.Matrix4();
					matrix.fromArray( nodeDef.matrix );
					node.applyMatrix4( matrix );

				} else {

					if ( nodeDef.translation !== undefined ) {

						node.position.fromArray( nodeDef.translation );

					}

					if ( nodeDef.rotation !== undefined ) {

						node.quaternion.fromArray( nodeDef.rotation );

					}

					if ( nodeDef.scale !== undefined ) {

						node.scale.fromArray( nodeDef.scale );

					}

				}

				parser.associations.set( node, {
					type: 'nodes',
					index: nodeIndex
				} );
				return node;

			} );

		}
		/**
   * Specification: https://github.com/KhronosGroup/glTF/tree/master/specification/2.0#scenes
   * @param {number} sceneIndex
   * @return {Promise<Group>}
   */


		loadScene( sceneIndex ) {

			const json = this.json;
			const extensions = this.extensions;
			const sceneDef = this.json.scenes[ sceneIndex ];
			const parser = this; // THREE.Loader returns THREE.Group, not Scene.
			// See: https://github.com/mrdoob/three.js/issues/18342#issuecomment-578981172

			const scene = new THREE.Group();
			if ( sceneDef.name ) scene.name = parser.createUniqueName( sceneDef.name );
			assignExtrasToUserData( scene, sceneDef );
			if ( sceneDef.extensions ) addUnknownExtensionsToUserData( extensions, scene, sceneDef );
			const nodeIds = sceneDef.nodes || [];
			const pending = [];

			for ( let i = 0, il = nodeIds.length; i < il; i ++ ) {

				pending.push( buildNodeHierachy( nodeIds[ i ], scene, json, parser ) );

			}

			return Promise.all( pending ).then( function () {

				return scene;

			} );

		}

	}

	function buildNodeHierachy( nodeId, parentObject, json, parser ) {

		const nodeDef = json.nodes[ nodeId ];
		return parser.getDependency( 'node', nodeId ).then( function ( node ) {

			if ( nodeDef.skin === undefined ) return node; // build skeleton here as well

			let skinEntry;
			return parser.getDependency( 'skin', nodeDef.skin ).then( function ( skin ) {

				skinEntry = skin;
				const pendingJoints = [];

				for ( let i = 0, il = skinEntry.joints.length; i < il; i ++ ) {

					pendingJoints.push( parser.getDependency( 'node', skinEntry.joints[ i ] ) );

				}

				return Promise.all( pendingJoints );

			} ).then( function ( jointNodes ) {

				node.traverse( function ( mesh ) {

					if ( ! mesh.isMesh ) return;
					const bones = [];
					const boneInverses = [];

					for ( let j = 0, jl = jointNodes.length; j < jl; j ++ ) {

						const jointNode = jointNodes[ j ];

						if ( jointNode ) {

							bones.push( jointNode );
							const mat = new THREE.Matrix4();

							if ( skinEntry.inverseBindMatrices !== undefined ) {

								mat.fromArray( skinEntry.inverseBindMatrices.array, j * 16 );

							}

							boneInverses.push( mat );

						} else {

							console.warn( 'THREE.GLTFLoader: Joint "%s" could not be found.', skinEntry.joints[ j ] );

						}

					}

					mesh.bind( new THREE.Skeleton( bones, boneInverses ), mesh.matrixWorld );

				} );
				return node;

			} );

		} ).then( function ( node ) {

			// build node hierachy
			parentObject.add( node );
			const pending = [];

			if ( nodeDef.children ) {

				const children = nodeDef.children;

				for ( let i = 0, il = children.length; i < il; i ++ ) {

					const child = children[ i ];
					pending.push( buildNodeHierachy( child, node, json, parser ) );

				}

			}

			return Promise.all( pending );

		} );

	}
	/**
 * @param {BufferGeometry} geometry
 * @param {GLTF.Primitive} primitiveDef
 * @param {GLTFParser} parser
 */


	function computeBounds( geometry, primitiveDef, parser ) {

		const attributes = primitiveDef.attributes;
		const box = new THREE.Box3();

		if ( attributes.POSITION !== undefined ) {

			const accessor = parser.json.accessors[ attributes.POSITION ];
			const min = accessor.min;
			const max = accessor.max; // glTF requires 'min' and 'max', but VRM (which extends glTF) currently ignores that requirement.

			if ( min !== undefined && max !== undefined ) {

				box.set( new THREE.Vector3( min[ 0 ], min[ 1 ], min[ 2 ] ), new THREE.Vector3( max[ 0 ], max[ 1 ], max[ 2 ] ) );

				if ( accessor.normalized ) {

					const boxScale = getNormalizedComponentScale( WEBGL_COMPONENT_TYPES[ accessor.componentType ] );
					box.min.multiplyScalar( boxScale );
					box.max.multiplyScalar( boxScale );

				}

			} else {

				console.warn( 'THREE.GLTFLoader: Missing min/max properties for accessor POSITION.' );
				return;

			}

		} else {

			return;

		}

		const targets = primitiveDef.targets;

		if ( targets !== undefined ) {

			const maxDisplacement = new THREE.Vector3();
			const vector = new THREE.Vector3();

			for ( let i = 0, il = targets.length; i < il; i ++ ) {

				const target = targets[ i ];

				if ( target.POSITION !== undefined ) {

					const accessor = parser.json.accessors[ target.POSITION ];
					const min = accessor.min;
					const max = accessor.max; // glTF requires 'min' and 'max', but VRM (which extends glTF) currently ignores that requirement.

					if ( min !== undefined && max !== undefined ) {

						// we need to get max of absolute components because target weight is [-1,1]
						vector.setX( Math.max( Math.abs( min[ 0 ] ), Math.abs( max[ 0 ] ) ) );
						vector.setY( Math.max( Math.abs( min[ 1 ] ), Math.abs( max[ 1 ] ) ) );
						vector.setZ( Math.max( Math.abs( min[ 2 ] ), Math.abs( max[ 2 ] ) ) );

						if ( accessor.normalized ) {

							const boxScale = getNormalizedComponentScale( WEBGL_COMPONENT_TYPES[ accessor.componentType ] );
							vector.multiplyScalar( boxScale );

						} // Note: this assumes that the sum of all weights is at most 1. This isn't quite correct - it's more conservative
						// to assume that each target can have a max weight of 1. However, for some use cases - notably, when morph targets
						// are used to implement key-frame animations and as such only two are active at a time - this results in very large
						// boxes. So for now we make a box that's sometimes a touch too small but is hopefully mostly of reasonable size.


						maxDisplacement.max( vector );

					} else {

						console.warn( 'THREE.GLTFLoader: Missing min/max properties for accessor POSITION.' );

					}

				}

			} // As per comment above this box isn't conservative, but has a reasonable size for a very large number of morph targets.


			box.expandByVector( maxDisplacement );

		}

		geometry.boundingBox = box;
		const sphere = new THREE.Sphere();
		box.getCenter( sphere.center );
		sphere.radius = box.min.distanceTo( box.max ) / 2;
		geometry.boundingSphere = sphere;

	}
	/**
 * @param {BufferGeometry} geometry
 * @param {GLTF.Primitive} primitiveDef
 * @param {GLTFParser} parser
 * @return {Promise<BufferGeometry>}
 */


	function addPrimitiveAttributes( geometry, primitiveDef, parser ) {

		const attributes = primitiveDef.attributes;
		const pending = [];

		function assignAttributeAccessor( accessorIndex, attributeName ) {

			return parser.getDependency( 'accessor', accessorIndex ).then( function ( accessor ) {

				geometry.setAttribute( attributeName, accessor );

			} );

		}

		for ( const gltfAttributeName in attributes ) {

			const threeAttributeName = ATTRIBUTES[ gltfAttributeName ] || gltfAttributeName.toLowerCase(); // Skip attributes already provided by e.g. Draco extension.

			if ( threeAttributeName in geometry.attributes ) continue;
			pending.push( assignAttributeAccessor( attributes[ gltfAttributeName ], threeAttributeName ) );

		}

		if ( primitiveDef.indices !== undefined && ! geometry.index ) {

			const accessor = parser.getDependency( 'accessor', primitiveDef.indices ).then( function ( accessor ) {

				geometry.setIndex( accessor );

			} );
			pending.push( accessor );

		}

		assignExtrasToUserData( geometry, primitiveDef );
		computeBounds( geometry, primitiveDef, parser );
		return Promise.all( pending ).then( function () {

			return primitiveDef.targets !== undefined ? addMorphTargets( geometry, primitiveDef.targets, parser ) : geometry;

		} );

	}
	/**
 * @param {BufferGeometry} geometry
 * @param {Number} drawMode
 * @return {BufferGeometry}
 */


	function toTrianglesDrawMode( geometry, drawMode ) {

		let index = geometry.getIndex(); // generate index if not present

		if ( index === null ) {

			const indices = [];
			const position = geometry.getAttribute( 'position' );

			if ( position !== undefined ) {

				for ( let i = 0; i < position.count; i ++ ) {

					indices.push( i );

				}

				geometry.setIndex( indices );
				index = geometry.getIndex();

			} else {

				console.error( 'THREE.GLTFLoader.toTrianglesDrawMode(): Undefined position attribute. Processing not possible.' );
				return geometry;

			}

		} //


		const numberOfTriangles = index.count - 2;
		const newIndices = [];

		if ( drawMode === THREE.TriangleFanDrawMode ) {

			// gl.TRIANGLE_FAN
			for ( let i = 1; i <= numberOfTriangles; i ++ ) {

				newIndices.push( index.getX( 0 ) );
				newIndices.push( index.getX( i ) );
				newIndices.push( index.getX( i + 1 ) );

			}

		} else {

			// gl.TRIANGLE_STRIP
			for ( let i = 0; i < numberOfTriangles; i ++ ) {

				if ( i % 2 === 0 ) {

					newIndices.push( index.getX( i ) );
					newIndices.push( index.getX( i + 1 ) );
					newIndices.push( index.getX( i + 2 ) );

				} else {

					newIndices.push( index.getX( i + 2 ) );
					newIndices.push( index.getX( i + 1 ) );
					newIndices.push( index.getX( i ) );

				}

			}

		}

		if ( newIndices.length / 3 !== numberOfTriangles ) {

			console.error( 'THREE.GLTFLoader.toTrianglesDrawMode(): Unable to generate correct amount of triangles.' );

		} // build final geometry


		const newGeometry = geometry.clone();
		newGeometry.setIndex( newIndices );
		return newGeometry;

	}

	THREE.GLTFLoader = GLTFLoader;

} )();
;
// This file is part of meshoptimizer library and is distributed under the terms of MIT License.
// Copyright (C) 2016-2020, by Arseny Kapoulkine (arseny.kapoulkine@gmail.com)
var MeshoptDecoder = (function() {
	"use strict";

	// Built with clang version 11.0.0 (https://github.com/llvm/llvm-project.git 0160ad802e899c2922bc9b29564080c22eb0908c)
	// Built from meshoptimizer 0.14
	var wasm_base = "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";
	var wasm_simd = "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";

	// Uses bulk-memory and simd extensions
	var detector = new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,3,2,0,0,5,3,1,0,1,12,1,0,10,22,2,12,0,65,0,65,0,65,0,252,10,0,0,11,7,0,65,0,253,15,26,11]);

	// Used to unpack wasm
	var wasmpack = new Uint8Array([32,0,65,253,3,1,2,34,4,106,6,5,11,8,7,20,13,33,12,16,128,9,116,64,19,113,127,15,10,21,22,14,255,66,24,54,136,107,18,23,192,26,114,118,132,17,77,101,130,144,27,87,131,44,45,74,156,154,70,167]);

	if (typeof WebAssembly !== 'object') {
		// This module requires WebAssembly to function
		return {
			supported: false,
		};
	}

	var wasm = wasm_base;

	if (WebAssembly.validate(detector)) {
		wasm = wasm_simd;
		0;
	}

	var instance;

	var promise =
		WebAssembly.instantiate(unpack(wasm), {})
		.then(function(result) {
			instance = result.instance;
			instance.exports.__wasm_call_ctors();
		});

	function unpack(data) {
		var result = new Uint8Array(data.length);
		for (var i = 0; i < data.length; ++i) {
			var ch = data.charCodeAt(i);
			result[i] = ch > 96 ? ch - 71 : ch > 64 ? ch - 65 : ch > 47 ? ch + 4 : ch > 46 ? 63 : 62;
		}
		var write = 0;
		for (var i = 0; i < data.length; ++i) {
			result[write++] = (result[i] < 60) ? wasmpack[result[i]] : (result[i] - 60) * 64 + result[++i];
		}
		return result.buffer.slice(0, write);
	}

	function decode(fun, target, count, size, source, filter) {
		var sbrk = instance.exports.sbrk;
		var count4 = (count + 3) & ~3; // pad for SIMD filter
		var tp = sbrk(count4 * size);
		var sp = sbrk(source.length);
		var heap = new Uint8Array(instance.exports.memory.buffer);
		heap.set(source, sp);
		var res = fun(tp, count, size, sp, source.length);
		if (res == 0 && filter) {
			filter(tp, count4, size);
		}
		target.set(heap.subarray(tp, tp + count * size));
		sbrk(tp - sbrk(0));
		if (res != 0) {
			throw new Error("Malformed buffer data: " + res);
		}
	};

	var filters = {
		// legacy index-based enums for glTF
		0: "",
		1: "meshopt_decodeFilterOct",
		2: "meshopt_decodeFilterQuat",
		3: "meshopt_decodeFilterExp",
		// string-based enums for glTF
		NONE: "",
		OCTAHEDRAL: "meshopt_decodeFilterOct",
		QUATERNION: "meshopt_decodeFilterQuat",
		EXPONENTIAL: "meshopt_decodeFilterExp",
	};

	var decoders = {
		// legacy index-based enums for glTF
		0: "meshopt_decodeVertexBuffer",
		1: "meshopt_decodeIndexBuffer",
		2: "meshopt_decodeIndexSequence",
		// string-based enums for glTF
		ATTRIBUTES: "meshopt_decodeVertexBuffer",
		TRIANGLES: "meshopt_decodeIndexBuffer",
		INDICES: "meshopt_decodeIndexSequence",
	};

	return {
		ready: promise,
		supported: true,
		decodeVertexBuffer: function(target, count, size, source, filter) {
			decode(instance.exports.meshopt_decodeVertexBuffer, target, count, size, source, instance.exports[filters[filter]]);
		},
		decodeIndexBuffer: function(target, count, size, source) {
			decode(instance.exports.meshopt_decodeIndexBuffer, target, count, size, source);
		},
		decodeIndexSequence: function(target, count, size, source) {
			decode(instance.exports.meshopt_decodeIndexSequence, target, count, size, source);
		},
		decodeGltfBuffer: function(target, count, size, source, mode, filter) {
			decode(instance.exports[decoders[mode]], target, count, size, source, instance.exports[filters[filter]]);
		}
	};
})();

if (typeof exports === 'object' && typeof module === 'object')
	module.exports = MeshoptDecoder;
else if (typeof define === 'function' && define['amd'])
	define([], function() {
		return MeshoptDecoder;
	});
else if (typeof exports === 'object')
	exports["MeshoptDecoder"] = MeshoptDecoder;
else
	(typeof self !== 'undefined' ? self : this).MeshoptDecoder = MeshoptDecoder;
;
/* LSX-R1 と LX09SP を動かすためのコード（three.js r128 で動作確認。ビルド不要、<script> で読むだけ）
   車種はモデルの中の名前で見分けるので、呼び方はどちらも同じ。寸法や可動範囲は SPEC に車種ごとに入っている

   使い方
     const loader = new THREE.GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
     loader.load('LSX-R1_ride.glb', g => {
       const bike = LSXR1.create(THREE, g.scene);      // g.scene をそのまま渡す
       scene.add(bike.object);
       // 毎フレーム
       bike.set({ speed, rpm, gear, throttle, brake, clutch, steer, lean });   // 変わった値だけでよい
       bike.update(dt);
     });

   LEAN SIXTY の物理の状態 S と車種データ b からは、まとめて変換できます
       bike.set(LSXR1.fromSim(S, b)); bike.update(dt);

   単位はメートル、ラジアン、秒。前が +Z、上が +Y、左が +X。原点は後輪軸の真下の地面。 */
(function (root) {
  'use strict';
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x, ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const near = (v, t, dt, tau) => v + (t - v) * (1 - Math.exp(-dt / Math.max(tau, 1e-4)));

  const DIM = { wheelbase: 1.418, frontRadius: .299, rearRadius: .322, frontAxle: [0, .299, 1.418], rearAxle: [0, .322, 0], rake: 24, frontWidth: .12, rearWidth: .20,
    eye: [0, 1.40, .66], eyeLook: [0, 1.13, 1.4], tuckEye: [0, 1.225, .83], tuckLook: [0, 1.04, 1.5],
    // ミラーの中心、そこに映る向き（通常の目の位置から見たとき。右は x の符号が逆）、映る範囲（縦の画角と縦横比）
    mirror: { pos: [.361, 1.000, 1.311], dir: [.0884, -.0101, -.996], fov: 11.9, aspect: 1.53 },
    // ゲームのライダー視点。目は eye の位置、見る向きは水平から pitch 下。focal と row は、今のコックピット写真（横 1536px）の上での焦点距離と、画面の中心にあたる高さ
    view: { pitch: .74, focal: 1280.4, row: 470.4, width: 1536 },
    // 動かしてよい範囲（この中なら部品どうしがぶつからない）
    maxSteer: .262, maxDive: .060, maxSquat: .050 };
  // 操作量 1 のときの角度（ラジアン）。lever は、離しているときのレバーの位置（モデルの初期位置より少し遠く。指が掛けやすい距離）
  const THROW = { lever: -.12, brake: .110, clutch: .270, throttle: 1.13, rearBrake: .090, shift: .15 };

  /* 車種ごとの寸法。LSX-R1 は上の DIM と THROW そのもの */
  const SPEC = {
    'LSX-R1': { id: 'yzf-r1-2026', dim: DIM, throw: THROW },
    'LX09SP': { id: 'mt09sp-2024', throw: { lever: 0, brake: .150, clutch: .250, throttle: 1.13, rearBrake: .090, shift: .15 },
      dim: { wheelbase: 1.430, frontRadius: .2997, rearRadius: .3146, frontAxle: [0, .2997, 1.430], rearAxle: [0, .3126, 0], rake: 24.7, frontWidth: .12, rearWidth: .18,
        eye: [0, 1.4613, .4285], eyeLook: [0, 1.0426, .9355], tuckEye: [0, 1.350, .56], tuckLook: [0, .98, 1.12], pp: [640.5, 392],
        mirror: { pos: [.3573, 1.2482, .9972], dir: [.5041, -.3033, -.8086], fov: 12.96, aspect: 1.728 }, view: { pitch: .69019, focal: 1280.4, row: 470.4, width: 1536 },
        maxSteer: .262, maxDive: .060, maxSquat: .050, swing: .530, rod: ['y', -.039],
        // 乗り手の腕：肩・ひじの向き、R1 の握りからこの車種の握りへの移し替え（3×4 行列。右は左右を返した座標）、レバーを握ったときの角度
        arms: { SH: [0.195, 1.2401, 0.3094], POLE: [0.46, -0.7954, -0.3909], YAW: -.21, ROLL: .2, rest: 0, pull: { L: .25, R: .15 }, use: { L: [1, 1, 0, 0], R: [1, 1, 0, 0] },      // レバー：離しているときの角度、握りきった角度、掛ける指、指の形
          pose: { L_rest: [[1.392, 0.186, 0.62], [1.28, 0.629, 0.656], [0.987, 1.171, 0.559], [0.0, 0.0, 0.0]], L_pull: [[1.601, -0.594, 0.64], [1.667, -0.439, 0.674], [1.589, -0.225, 0.646], [0.0, 0.0, 0.0]], R_rest: [[1.337, 0.263, 0.609], [1.315, 0.43, 0.648], [0.956, 1.168, 0.556], [0.0, 0.0, 0.0]], R_pull: [[1.386, -0.214, 0.646], [1.383, -0.068, 0.667], [1.214, 0.249, 0.654], [0.658, 0.896, 0.508]] },
          X: { L: [0.97578, -0.19935, -0.090109, 0.29678, 0.21836, 0.91263, 0.34558, -0.15163, 0.013345, -0.35689, 0.93405, 0.21137], R: [0.95872, -0.24977, -0.1359, 0.40553, 0.28093, 0.90588, 0.31695, -0.14463, 0.043944, -0.34205, 0.93865, 0.21072] } } } } };      // rod＝シフトペダルの角度 1 に対する、リンクの動き（軸と m）
  const specOf = m => { for (const k in SPEC) { let hit = null; m.traverse(o => { if (o.name === k) hit = k; }); if (hit) return SPEC[hit]; } return SPEC['LSX-R1']; };

  /* いまの入力（クラッチは 0＝つながっている、1＝切っている） */
  const REST = { speed: 0, rpm: 0, gear: 'N', throttle: 0, brake: 0, rearBrake: 0, clutch: 0, steer: 0, dive: 0, squat: 0, turn: 0, hazard: false, headlight: true, ignition: true };

  /* LEAN SIXTY の物理の状態 → このモデルの入力。
     クイックシフター付きの車種（b.manualShift が無い）は、クラッチを握るのは発進と、手でクラッチを切ったときだけ。
     クイックシフターの無い車種は、変速のたびに握る */
  function fromSim(S, b) {
    let c = 0;
    if (S.running && S.gear > 0) {
      if (S.clutch) c = 1;
      else if (b && b.manualShift && S.clT > 0) c = 1;
      else if (b && b.manualShift && S.sync) c = 1 - clamp((S.reT || 0) / (S.clDir < 0 ? .45 : .14), 0, 1);
      else if (!S.locked && !S.sync && !(S.blipT > 0) && !(S.clT > 0) && S.v < 8) c = 1 - clamp(S.eng || 0, 0, 1);
    }
    return { speed: S.v, rpm: S.ign ? S.rpm : 0, gear: S.gear > 0 ? S.gear : 'N', throttle: S.thrUser === undefined ? S.thrEff || 0 : S.thrUser, brake: S.brU === undefined ? S.brake || 0 : S.brU, clutch: c, ignition: !!S.ign };
  }

  function create(THREE, model, opt) {
    opt = Object.assign({ dash: true, dashFps: 20, dashWidth: 1280 }, opt); const spec = opt.spec || specOf(model), DIM = spec.dim, THROW = spec.throw, ROD = DIM.rod || ['z', .032];
    const N = {}, base = {}, srgb = t => { if ('colorSpace' in t) t.colorSpace = 'srgb'; else t.encoding = THREE.sRGBEncoding; };
    model.traverse(o => { if (o.name && !N[o.name]) N[o.name] = o; });
    for (const k of ['fork_lower', 'shift_rod', 'steering', 'swingarm']) if (N[k]) base[k] = { p: N[k].position.clone(), r: N[k].rotation.clone() };
    const S = Object.assign({}, REST), V = { throttle: 0, brake: 0, clutch: 0, rearBrake: 0, steer: 0, dive: 0, squat: 0, wf: 0, wr: 0, shift: 0, shiftT: 9, shiftDir: 1, gear: 'N', blink: 0, t: 0 };
    // 灯火は素材を複製して持つ（同じモデルを何台も置いても、別々に光る）
    const lamp = n => { const out = []; model.traverse(o => { if (o.isMesh && o.name.indexOf(n) === 0) { o.material = o.material.clone(); out.push(o.material); } }); return out; };
    const L = { drl: lamp('light_drl'), tail: lamp('light_tail'), brake: lamp('light_brake'), tl: lamp('light_turn_L'), tr: lamp('light_turn_R') };
    for (const m of L.tl.concat(L.tr)) m.emissive.setRGB(1, .36, .03);
    // メーター
    let D = null;
    if (opt.dash && N.dash_screen && typeof document !== 'undefined' && root.drawLsxDash) {
      const m = N.dash_screen.isMesh ? N.dash_screen : N.dash_screen.children.find(o => o.isMesh);
      if (m) { const cv = document.createElement('canvas'); cv.width = opt.dashWidth; cv.height = Math.round(opt.dashWidth * 770 / 1280); const tx = new THREE.CanvasTexture(cv); tx.flipY = false; srgb(tx); m.material = m.material.clone(); m.material.emissiveMap = tx; m.material.needsUpdate = true; D = { g: cv.getContext('2d'), tx, m, k: '', t: 9, info: {} }; }
    }
    const M0 = new THREE.Matrix4(), M1 = new THREE.Matrix4(), pull = (v, free) => v <= 0 ? 0 : free * ss(0, .06, v) + (1 - free) * v;      // 遊び → 手応えのある範囲

    const B = {
      object: model, nodes: N, state: S, values: V, id: spec.id, dim: DIM, throw: THROW, glow: 1,                                   // glow＝メーターの明るさ（露出を下げて描くときは 1/露出 くらい）
      set(o) { for (const k in o) if (o[k] !== undefined) S[k] = o[k]; return B; },
      /* メーターの文字（モード、時計、燃料など）。drawLsxDash を読み込んだときだけ使う */
      dashOff() { D = null; },      // メーターの中身を、外から描くとき
      dashInfo(o) { if (D) { Object.assign(D.info, o); D.k = ''; } return B; },
      /* 目の位置と見る先を、カメラに入れる。k＝0 通常、1 伏せ */
      eye(cam, k) {
        k = clamp(k || 0, 0, 1); const a = new THREE.Vector3(...DIM.eye).lerp(new THREE.Vector3(...DIM.tuckEye), k), b = new THREE.Vector3(...DIM.eyeLook).lerp(new THREE.Vector3(...DIM.tuckLook), k);
        model.updateMatrixWorld(true); const up = new THREE.Vector3(0, 1, 0).transformDirection(model.matrixWorld); cam.up.copy(up); cam.position.copy(model.localToWorld(a)); cam.lookAt(model.localToWorld(b)); return cam;
      },
      /* ゲームのライダー視点を、カメラに入れる（位置・向き・画角のすべて。cam の行列を直接書く）
           h  頭の動き。LEAN SIXTY の HP をそのまま渡す（x 右・y 下・z 前 m、ro 傾き、ya 向き、hy0 地平線の高さ、geo 今の写真の置き場所）。HP が無い所では LSXR1.head() の結果
           o  { W, H 画面の大きさ px、f 景色のカメラの焦点距離 px、f0 止まっているときの f（WB*.95）、dx, dy 振動のずれ px }
         今の写真と同じ場所・同じ大きさに映り、頭の動きも写真の描き直し（islWarp）と同じ式で効く。遠近だけが本物になる */
      view(cam, h, o) {
        // zf＝速度で変わる画角。写真と同じく、地平線の高さを中心に縮む
        const g = h.geo, v = DIM.view, zf = o.f / o.f0, F = v.focal * g.ku * zf, px = g.gx + (DIM.pp ? (DIM.pp[0] - 640) * 1.2 * g.ku * zf : 0) + (o.dx || 0), py = h.hy0 + (g.Yt + v.row * g.ku - h.hy0) * zf + (o.dy || 0), n = o.near || .03, r = o.far || 20, W = o.W, H = o.H, E = DIM.eye, c = Math.cos(v.pitch), s = Math.sin(v.pitch);
        cam.matrixAutoUpdate = false; cam.near = n; cam.far = r; cam.projectionMatrix.set(2 * F / W, 0, 1 - 2 * px / W, 0, 0, 2 * F / H, 2 * py / H - 1, 0, 0, 0, -(r + n) / (r - n), -2 * r * n / (r - n), 0, 0, -1, 0); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
        // 目の動きの効かせ方：伏せ・リーンイン・ブレーキで、メーター・ハンドル・ミラーの大きさと位置が、今の写真（islWarp）と同じように変わる係数。縦画面と横画面で違うので、地平線からメーターまでの角度（tn）で決める
        const a = Math.atan((h.hy0 - py) / F), dn = Math.atan((h.hy0 + (g.Yt + g.mr * g.ku - h.hy0) * zf - py) / F) - a, tn = Math.tan(dn), x = h.x * clamp(1.55 - .30 * tn, 1.1, 1.55), y = h.y * clamp(.13 + .79 * tn, .2, .85), z = h.z * clamp(.94 - .21 * tn, .7, .95);
        M0.set(-1, 0, 0, E[0], 0, c, s, E[1], 0, s, -c, E[2], 0, 0, 0, 1).multiply(M1.makeRotationX(-a)).multiply(M1.makeTranslation(x, -y, -z)).multiply(M1.makeRotationZ(-h.ro))      // 前後・上下・傾きは、地平線の向きを軸にする
         .multiply(M1.makeRotationY(h.ya)).multiply(M1.makeRotationX(a));
        model.updateMatrixWorld(true); cam.matrix.multiplyMatrices(model.matrixWorld, M0); if (cam.parent) cam.matrix.premultiply(M1.copy(cam.parent.matrixWorld).invert()); cam.matrixWorldNeedsUpdate = true; cam.updateMatrixWorld(true); return cam;
      },
      update(dt) {
        dt = clamp(dt || 0, 0, .1); V.t += dt;
        // 手と足の操作：急に変わる値も、人の動きの速さでついていく
        V.throttle = near(V.throttle, clamp(S.throttle, 0, 1), dt, .045); V.brake = near(V.brake, clamp(S.brake, 0, 1), dt, .06); V.rearBrake = near(V.rearBrake, clamp(S.rearBrake, 0, 1), dt, .07);
        V.clutch = near(V.clutch, clamp(S.clutch, 0, 1), dt, S.clutch > V.clutch ? .045 : .06); V.steer = clamp(S.steer, -DIM.maxSteer, DIM.maxSteer); V.dive = clamp(S.dive, -.03, DIM.maxDive); V.squat = clamp(S.squat, -.03, DIM.maxSquat);
        if (S.gear !== V.gear) { const a = V.gear === 'N' ? 0 : +V.gear, b = S.gear === 'N' ? 0 : +S.gear; if (b || a) { V.shiftDir = b > a && !(a === 0 && b === 1) ? 1 : -1; V.shiftT = 0; } V.gear = S.gear; }
        V.shiftT += dt; V.shift = V.shiftDir * Math.sin(Math.PI * clamp(V.shiftT / .16, 0, 1));
        const r = (n, a, x) => { if (N[n]) N[n].rotation[a] = x; };
        r('lever_brake', 'y', THROW.lever + THROW.brake * pull(V.brake, .22)); r('lever_clutch', 'y', THROW.lever + THROW.clutch * pull(V.clutch, .12)); r('throttle', 'y', THROW.throttle * V.throttle); r('pedal_brake', 'y', THROW.rearBrake * V.rearBrake); r('pedal_shift', 'y', THROW.shift * V.shift);
        if (N.shift_rod) N.shift_rod.position[ROD[0]] = base.shift_rod.p[ROD[0]] + ROD[1] * THROW.shift * V.shift;
        r('steering', 'y', V.steer); if (N.fork_lower) N.fork_lower.position.y = base.fork_lower.p.y + V.dive; if (N.swingarm) N.swingarm.rotation.x = Math.asin(V.squat / (DIM.swing || .588));
        V.wf = (V.wf + S.speed / DIM.frontRadius * dt) % (Math.PI * 2); V.wr = (V.wr + S.speed / DIM.rearRadius * dt) % (Math.PI * 2); r('wheel_front', 'x', V.wf); r('wheel_rear', 'x', V.wr);
        if (B.casterNodes) for (const [a, b] of B.casterNodes) { b.position.copy(a.position); b.rotation.copy(a.rotation); }
        // 灯火
        const on = S.ignition, bl = S.brake > .02 || S.rearBrake > .02; V.blink = (S.turn || S.hazard) ? V.blink + dt : 0; const f = on && (V.blink % .7) < .38 && V.blink > 0, set = (a, x) => { for (const m of a) m.emissiveIntensity = x; };
        set(L.drl, on && S.headlight ? 3 : 0); set(L.tail, on ? 1.6 : 0); set(L.brake, on && bl ? 4.5 : on ? .35 : 0); set(L.tl, f && (S.hazard || S.turn > 0) ? 3 : 0); set(L.tr, f && (S.hazard || S.turn < 0) ? 3 : 0);
        if (N.tell_neutral) N.tell_neutral.visible = on && S.gear === 'N'; if (N.tell_abs) N.tell_abs.visible = on && S.speed < 1.5; if (N.tell_warn) N.tell_warn.visible = on && S.rpm < 300;
        // メーター：値が変わったときだけ、決めた回数まで描き直す
        if (D) { D.t += dt; if (D.t >= 1 / opt.dashFps) { const q = [on, Math.round(S.rpm / 60), Math.round(S.speed * 3.6), S.gear].join(); if (q !== D.k) { D.k = q; D.t = 0; if (on) root.drawLsxDash(D.g, Object.assign({}, D.info, { rpm: S.rpm, speed: S.speed * 3.6, gear: S.gear })); D.tx.needsUpdate = true; } } D.m.material.emissiveIntensity = on ? B.glow : 0; }
        return B;
      },
      /* ミラーに映る景色を描くためのカメラを、実際に映る向きに置く。wide＝1 で実物どおり、1.5 くらいにすると広く見える
           const rt = new THREE.WebGLRenderTarget(512, 336), mc = new THREE.PerspectiveCamera(12, 1.53, .3, 1500);
           bike.mirrorCamera('L', mc); bike.object.visible = false; renderer.setRenderTarget(rt); renderer.render(scene, mc); renderer.setRenderTarget(null); bike.object.visible = true;
           bike.mirror('L', rt.texture); */
      mirrorCamera(side, cam, wide) {
        const k = side === 'L' ? 1 : -1, c = DIM.mirror, p = new THREE.Vector3(k * c.pos[0], c.pos[1], c.pos[2]), d = new THREE.Vector3(k * c.dir[0], c.dir[1], c.dir[2]); model.updateMatrixWorld(true);
        cam.up.set(0, 1, 0).transformDirection(model.matrixWorld); cam.position.copy(model.localToWorld(p.clone())); cam.lookAt(model.localToWorld(p.add(d))); cam.fov = c.fov * (wide || 1); cam.aspect = c.aspect; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); return cam;
      },
      /* ミラーに映す絵。後ろ向きのカメラで描いた WebGLRenderTarget の texture を、そのまま渡す（鏡の向きは UV に入っている）。
         side＝'L' か 'R'。tex を null にすると元の鏡（環境マップの映り込み）に戻る */
      mirror(side, tex) {
        const m = N['mirror_' + side]; if (!m) return B; if (!m.userData.m0) m.userData.m0 = m.material;
        if (!tex) { m.material = m.userData.m0; return B; }
        if (!m.userData.m1) m.userData.m1 = new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide });
        if (m.userData.m1.map !== tex) { m.userData.m1.map = tex; m.userData.m1.needsUpdate = true; } m.material = m.userData.m1; return B;
      },
      /* 影だけを落とす別のモデル（LSX-R1_far.glb か _chase.glb の g.scene）を重ねる。ride 系は見えない面を削ってあり、影が欠けるため */
      shadow(caster) {
        const inv = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }); caster.traverse(o => { if (o.isMesh) { const cut = o.material.transparent || o.name.indexOf('dash') === 0; o.material = inv; o.castShadow = !cut; o.receiveShadow = false; o.visible = !cut; o.renderOrder = -1; } });
        model.traverse(o => { if (o.isMesh) o.castShadow = false; }); const C = {}; caster.traverse(o => { if (o.name && !C[o.name]) C[o.name] = o; }); B.casterNodes = ['steering', 'fork_lower', 'wheel_front', 'swingarm', 'wheel_rear', 'lever_brake', 'lever_clutch', 'throttle'].filter(n => C[n] && N[n]).map(n => [N[n], C[n]]);
        caster.position.set(0, 0, 0); caster.rotation.set(0, 0, 0); model.add(caster); return B.update(0);
      }
    };
    B.update(0); return B;
  }
  /* 頭と体の動き：LEAN SIXTY の islPose と同じ計算（ゲームの中では、ゲームの HP をそのまま使えばよいので不要。見本ページと検証用）
       const h = LSXR1.head(); h.step(dt, { v, ac, accel, throttle, brake, look, slide }); bike.view(cam, h.at(LSXR1.layout(W, H)), …)
     v 速さ m/s、ac 横の加速度（右へ曲がるときが＋）、accel 前後の加速度、look 視線の向き rad（右が＋）。L 体の入れ具合（左が＋）、T 伏せ、B ブレーキで起こした量 */
  function head() {
    const P = { L: 0, Lv: 0, T: 0, Tv: 0, B: 0, E: 0, x: 0, y: 0, z: 0, ro: 0, ya: 0, ph: 0, st: 0, cx: 0, cy: 0, g: 0, j: 0, geo: null, hy0: 0 };
    P.at = l => { P.geo = l; P.hy0 = l.hy0; return P; };
    P.step = (dt, q) => {
      const v = q.v || 0; if (v < 1.2 && !(P.L || P.T)) { P.L = P.Lv = P.T = P.Tv = P.B = P.x = P.y = P.z = P.ro = P.ya = P.cx = P.cy = P.ph = 0; return P; }
      dt = Math.min(dt, .05); if (!(dt > 0)) return P; const n = Math.max(1, Math.ceil(dt / .012)), h = dt / n, mv = ss(2, 9, v), ac = q.ac || 0, aS = q.accel || 0, th = clamp(q.throttle || 0, 0, 1), br = clamp(q.brake || 0, 0, 1), sv = ss(20, 56, v), aL = Math.abs(P.L), k = t => 1 - Math.exp(-dt / t);
      const p0 = clamp(Math.atan(-ac / 9.81), -1, 1), o = P.ph; P.ph += (p0 - P.ph) * k(.045);
      const w = clamp((P.ph - o) / dt, -2.6, 2.6), s = clamp(Math.atan(-1.42 * ac / Math.max(v * v, 30)), -.15, .15) * mv - .020 * w * mv; P.st += (s - P.st) * k(.07);     // 曲がる半径ぶんの切れ角＋倒し込む瞬間の当て舵
      const Lt = (p0 < 0 ? -1 : 1) * Math.pow(ss(.05, .86, Math.abs(p0)), .82) * mv, Tt = br > .06 ? 0 : Math.max(sv * (.30 + .70 * ss(.12, .75, th)), .42 * ss(.4, .95, th) * ss(1.5, 6, aS)), Bt = Math.max(br * ss(8, 24, v) * ss(.5, 5, -aS), .35 * ss(3, 9, -aS)) * (1 - .55 * aL);
      const spring = (a, b, t, w) => { P[b] += (w * w * (t - P[a]) - 2 * w * P[b]) * h; P[a] += P[b] * h; }; for (let i = 0; i < n; i++) { spring('L', 'Lv', Lt, Math.abs(Lt) > aL ? 13 : 12); spring('T', 'Tv', Tt, Tt > P.T ? 5.2 : br > .06 ? 12 : 7.5); }
      P.B += (Bt - P.B) * k(Bt > P.B ? .13 : th > .15 || aL > .4 ? .26 : .85); P.g += (clamp(aS, -11, 8) - P.g) * k(.16); P.j += ((q.bump || 0) - P.j) * k(.09);
      const L = P.L, l = Math.abs(L), B = P.B, T = P.E = Math.max(P.T, Math.min(1, l * 1.05)); P.x = -.072 * L; P.y = .085 * T + .020 * l - .050 * B + P.j; P.z = .135 * T - .050 * B - .0018 * P.g; P.ro = .155 * P.ph; P.ya = -.24 * (q.look || 0) + (q.slide || 0) * .6;
      P.cx = -(.32 * Math.sin(P.ph) + .09 * L); P.cy = -Math.min(.50, .62 * (1 - Math.cos(P.ph)) + .34 * T - .06 * B) - P.j; return P;                                     // 景色を見る目の位置（車線の中での横・上下のずれ m）
    };
    return P;
  }
  /* 画面の大きさから、今のコックピット写真と同じ置き場所を作る（ゲームの中では HP.geo をそのまま使う） */
  function layout(W, H) { const WB = W / H > 1.62 ? H * 1.5625 : W, tall = W / H < .75, hy0 = H * (tall ? .473 : .488), ku = WB * (tall ? 1 : .9) / 1536; return { WB, f0: WB * .95, gx: W / 2, ku, Yt: hy0 + (tall ? 498 : -58) * ku, mr: 318, hy0 }; }      // 縦長の画面では、路面が広く見えるよう車体を下げる

  /* 空と地面の色から、映り込み用の環境マップを作る（金属・塗装・クリアの見え方はこれで決まる。無いと黒っぽく沈む）
       scene.environment = LSXR1.env(THREE, renderer, { top: 0x2b5fb0, horizon: 0xcfe0ee, ground: 0x3a3b3d, sun: [dx, dy, dz], sunColor: 0xfff1dd });
     sun はこのシーンでの太陽の方向。時間帯や天気が変わったときだけ作り直せばよい（前のものは dispose する） */
  function env(THREE, renderer, o) {
    o = Object.assign({ top: 0x2b5fb0, horizon: 0xcfe0ee, ground: 0x3a3b3d, sun: null, sunColor: 0xfff1dd, sunPower: 18, size: 256 }, o);
    const sc = new THREE.Scene(), g = new THREE.SphereGeometry(50, 64, 48), p = g.attributes.position, c = new Float32Array(p.count * 3), C = x => { const k = new THREE.Color(x); return k.convertSRGBToLinear && THREE.ColorManagement === undefined ? k.convertSRGBToLinear() : k; };
    const a = C(o.top), b = C(o.horizon), d = C(o.ground), q = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const h = p.getY(i) / 50; if (h > 0) q.copy(b).lerp(a, Math.pow(h, .55)); else q.copy(d).lerp(b, Math.max(0, 1 + h * 14) * .35); c[i * 3] = q.r; c[i * 3 + 1] = q.g; c[i * 3 + 2] = q.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, toneMapped: false }); sc.add(new THREE.Mesh(g, m));
    if (o.sun) { const sm = new THREE.MeshBasicMaterial({ toneMapped: false }); sm.color.copy(C(o.sunColor)).multiplyScalar(o.sunPower); const s = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 12), sm); s.position.set(o.sun[0], o.sun[1], o.sun[2]).normalize().multiplyScalar(44); sc.add(s); }
    const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(sc, 0, .1, 200).texture; pm.dispose(); g.dispose(); m.dispose(); return t;
  }

  /* 読み込みの短縮形。LSXR1.load(THREE, 'LSX-R1_ride.glb').then(bike => scene.add(bike.object)) */
  function load(THREE, url, opt) {
    const L = new (THREE.GLTFLoader || opt.GLTFLoader)(); L.setMeshoptDecoder((opt && opt.MeshoptDecoder) || root.MeshoptDecoder);
    return new Promise((ok, ng) => L.load(url, g => ok(create(THREE, g.scene, opt)), undefined, ng));
  }
  root.LSXR1 = { create, load, env, fromSim, head, layout, DIM, THROW, REST, SPEC };
  if (typeof module !== 'undefined') module.exports = root.LSXR1;
})(typeof window !== 'undefined' ? window : globalThis);
;
/* LSX-R1 と LX09SP のハンドルを握る腕（手袋と袖）。three.js r128

     const arms = LSXArms.create(THREE, [グローブ, 袖], bike);     // モデルの scene（glb/wear/ の中身。lsxr1-ls60.js が読む）。bike＝LSXR1.create の戻り値。bike.object の中に入る
     arms.update(dt, camera);                                  // 毎フレーム。bike.update と bike.view のあとに呼ぶ

   ・右手：スロットルに合わせて手首が動く。ブレーキは人差し指と中指をレバーに掛けて握る
   ・左手：クラッチを切るときだけ、指（LSX-R1 は 4 本、LX09SP は 2 本）をレバーに掛けて握る（クイックシフター付きの車種は、発進のときだけ）
   ・肩は目の下・少し後ろにあり、目の動き（伏せ、腰ずらし）についていく。ひじは少し外へ張って軽く曲がり、前腕は外側から斜めに握りへ入る
   左腕の形だけを持ち、右腕は鏡にして使う。座標は bike.object と同じ（左が +X、上が +Y、前が +Z、単位 m） */
(function (root) {
  'use strict';
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x, ss = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  // 指が握りからレバーへ移る途中の形（伸ばして上から越える）。[付け根, 第 2 関節, 第 1 関節]
  const OVER = [1.92, .75, .70], FINGERS = { L: [1, 1, 1, 1], R: [1, 1, 0, 0] };
  // 乗車姿勢：SH 肩の位置、POLE ひじの向き、YAW 握りの上での手の回し（前腕の向きに手をそわせる）、ROLL 前腕の回し（革の面を目の側へ）
  const SH = [.195, 1.185, .53], POLE = [.46, -.775, -.43], YAW = -.21, ROLL = .2;

  function create(T, src, bike, opt) {
    opt = opt || {}; const dm = bike.dim || root.LSXR1.DIM, AR = Object.assign({}, dm.arms, {"yzf-r1-2026":{"pull":{"L":0.03,"R":-0.02},"lift":{"L":0.105,"R":0.105},"pose":{"L_rest":[[1.149,0.741,0.643],[1.112,0.807,0.497],[1.073,0.814,0.496],[1.047,0.724,0.517]],"L_pull":[[1.02,0.466,0.538],[0.899,0.503,0.392],[0.886,0.477,0.378],[0.916,0.44,0.359]],"R_rest":[[1.149,0.742,0.643],[1.112,0.807,0.497],[0.0,0.0,0.0],[0.0,0.0,0.0]],"R_pull":[[1.094,0.504,0.538],[1.005,0.543,0.392],[0.0,0.0,0.0],[0.0,0.0,0.0]]}},"mt09sp-2024":{"scl":{"L":0.8,"R":0.8},"pull":{"L":0.14,"R":0.11},"lift":{"L":0.105,"R":0.105},"pose":{"L_rest":[[1.169,0.809,0.668],[1.242,0.956,0.555],[0.0,0.0,0.0],[0.0,0.0,0.0]],"L_pull":[[1.107,0.534,0.538],[1.184,0.674,0.393],[0.0,0.0,0.0],[0.0,0.0,0.0]],"R_rest":[[1.14,0.805,0.697],[1.164,0.901,0.557],[0.0,0.0,0.0],[0.0,0.0,0.0]],"R_pull":[[1.208,0.643,0.604],[1.23,0.749,0.47],[0.0,0.0,0.0],[0.0,0.0,0.0]]}},"ninja-h2r":{"scl":{"L":0.8,"R":0.8},"pull":{"L":0.16,"R":0.11},"lift":{"L":0.105,"R":0.105},"pose":{"L_rest":[[1.418,0.952,0.643],[1.357,0.939,0.497],[0.0,0.0,0.0],[0.0,0.0,0.0]],"L_pull":[[1.401,0.661,0.538],[1.258,0.66,0.392],[0.0,0.0,0.0],[0.0,0.0,0.0]],"R_rest":[[1.418,0.952,0.642],[1.358,0.94,0.497],[0.0,0.0,0.0],[0.0,0.0,0.0]],"R_pull":[[1.417,0.734,0.538],[1.316,0.7,0.392],[0.0,0.0,0.0],[0.0,0.0,0.0]]}},"cb400sf-nc42":{"scl":{"L":0.8,"R":0.8},"pull":{"L":0.16,"R":0.11},"lift":{"L":0.105,"R":0.105},"pose":{"L_rest":[[0.967,0.633,0.629],[0.96,0.703,0.477],[0.0,0.0,0.0],[0.0,0.0,0.0]],"L_pull":[[0.954,0.448,0.541],[0.924,0.484,0.381],[0.0,0.0,0.0],[0.0,0.0,0.0]],"R_rest":[[0.965,0.631,0.628],[0.968,0.71,0.479],[0.0,0.0,0.0],[0.0,0.0,0.0]],"R_pull":[[0.984,0.482,0.551],[0.964,0.535,0.396],[0.0,0.0,0.0],[0.0,0.0,0.0]]}}}[bike.id]), SH_ = AR.SH || SH, POLE_ = AR.POLE || POLE, YAW_ = AR.YAW === undefined ? YAW : AR.YAW, ROLL_ = AR.ROLL === undefined ? ROLL : AR.ROLL; const V3 = T.Vector3, M4 = T.Matrix4, Q4 = T.Quaternion, nodes = [].concat(src).map(s => { let n = null; s.traverse(o => { if (o.userData && o.userData.rig) n = o; }); return n; }), G = nodes[0].userData.rig, v3 = a => new V3(a[0], a[1], a[2]);
    const P0 = v3(G.P0), D = v3(G.D), W = v3(G.W), E = v3(G.E), S = v3(G.S), S0 = v3(opt.shoulder || SH_), LU = E.distanceTo(S), LF = W.distanceTo(E), EYE = v3(dm.eye), HIP = v3(AR.hip || [0, .93, .27]), J = ['index', 'middle', 'ring', 'little'].map(k => G.J[k].map(v3));
    const out = new T.Group(); out.name = 'arms'; const parts = []; nodes.forEach((n, i) => n.children.forEach(o => { if (o.isMesh) { o.updateMatrix(); parts.push([o, i]); } }));
    const mats = new Map(), mat = m => { if (!mats.has(m)) { const c = m.clone(); c.skinning = true; c.side = T.FrontSide; c.envMapIntensity = opt.env === undefined ? 1 : opt.env; mats.set(m, c); } return mats.get(m); };
    const side = s => {
      const g = new T.Group(), bones = G.bones.map(n => { const b = new T.Bone(); b.name = n; b.matrixAutoUpdate = false; g.add(b); return b; }), sk = new T.Skeleton(bones, bones.map(() => new M4())); if (s === 'R') g.scale.x = -1; out.add(g);
      for (const [p, i] of parts) { const m = new T.SkinnedMesh(p.geometry, mat(p.material)); p.matrix.decompose(m.position, m.quaternion, m.scale); m.updateMatrix(); m.bind(sk, m.matrix); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.name = p.name; m.userData.part = i; g.add(m); }
      const X = new M4(), a = AR.X && AR.X[s]; if (a) X.set(...a, 0, 0, 0, 1);      // R1 の握りの形 → この車種の握り（右は左右を返した座標）
      return { s, k: s === 'R' ? -1 : 1, bones, X, on: 0, pull: 0, tw: 0 };
    };
    const A = [side('L'), side('R')]; bike.object.add(out);
    // 静止した形での、骨の向き（ひじの面）
    const basis = (a, n) => { const x = a.clone().normalize(), z = n.clone().addScaledVector(x, -n.dot(x)).normalize(), y = new V3().crossVectors(z, x); return new M4().makeBasis(x, y, z); }, qOf = m => new Q4().setFromRotationMatrix(m);
    const n0 = new V3().crossVectors(E.clone().sub(S), W.clone().sub(E)), q0f = qOf(basis(W.clone().sub(E), n0)).invert(), q0u = qOf(basis(E.clone().sub(S), n0)).invert(), ax0 = W.clone().sub(E).normalize();
    // 手を回す軸（手の甲の法線）と中心（中指と薬指のあいだの、握りの芯）
    const h0 = J.reduce((a, j) => a.add(j[0]), new V3()).multiplyScalar(.25).sub(W).normalize(), NH = new V3().crossVectors(D, h0).normalize(), PV = P0.clone().addScaledVector(D, J[1][1].clone().add(J[2][1]).multiplyScalar(.5).sub(P0).dot(D));
    const about = (m, c, ax, a) => m.multiply(new M4().makeTranslation(c.x, c.y, c.z)).multiply(new M4().makeRotationAxis(ax, a)).multiply(new M4().makeTranslation(-c.x, -c.y, -c.z)), rigid = (m, q, from, to) => m.compose(to.clone().sub(from.clone().applyQuaternion(q)), q, new V3(1, 1, 1));
    const PULL = AR.pull || G.pull, REST = AR.rest === undefined ? G.rest : AR.rest, POSE = Object.assign({}, G.pose, AR.pose), USE = AR.use || FINGERS; /* 車種ごとの、レバーの角度・指の形・使う指 */ const N = bike.nodes, steerAx = N.steering_axis; steerAx.updateMatrix(); const AX = steerAx.matrix.clone(), AXi = AX.clone().invert(), nD = D.clone().negate(), eye = new V3(), MI = new M4().makeScale(-1, 1, 1), tmp = new M4(), inv = new M4(), cr = new V3();

    const B = {
      object: out, rig: G, map: { L: A[0].X.clone(), R: new M4().multiplyMatrices(MI, A[1].X).multiply(MI) }, hold: { L: 0, R: 0 },      // hold＝指をレバーに掛けている割合
      update(dt, cam) {
        dt = clamp(dt || 0, 0, .1); const V = bike.values, on = out.visible; if (!on) return B;
        // 目の位置と傾き（車体から見た）
        let roll = 0; eye.copy(EYE); if (cam) { inv.copy(bike.object.matrixWorld).invert(); tmp.multiplyMatrices(inv, cam.matrixWorld); eye.setFromMatrixPosition(tmp); cr.setFromMatrixColumn(tmp, 0); roll = Math.asin(clamp(cr.y, -1, 1)); }
        const dx = eye.x - EYE.x, dy = eye.y - EYE.y, dz = eye.z - EYE.z, tuck = clamp(-dy / .17, 0, 1), st = new M4().makeRotationY(V.steer).premultiply(AX).multiply(AXi);
        for (const a of A) {
          const R = a.s === 'R', want = R ? V.brake : V.clutch, lv = N[R ? 'lever_brake' : 'lever_clutch'], full = PULL[a.s] - REST;
          // レバーは、指が掛かってから動く
          a.on = clamp(a.on + (want > .012 ? dt / (R ? .10 : .14) : -dt / .22), 0, 1); const r = ss(a.on); B.hold[a.s] = r; if (lv) { const p = clamp((lv.rotation.y - REST) / full, 0, 1) * ss((a.on - .55) / .45); lv.rotation.y = REST + full * p; a.pull = p; }
          // 手：握りの芯のまわりに回す（スロットルを開けると手首が下がる）
          const tw = R ? (.09 - .70 * V.throttle) * (1 - r) : .03 * (1 - r); a.tw = tw; const tl = tw - (AR.lift ? AR.lift[a.s] * r : 0); const H = new M4().copy(st); if (R) H.premultiply(MI).multiply(MI); H.multiply(a.X); about(H, P0, D, tl); about(H, PV, NH, YAW_ * (1 - r));      // 指をレバーに掛けるときは、手をまっすぐに戻す
          // 肩：体の動きについていく
          const s = S0.clone().sub(HIP).applyAxisAngle(new V3(0, 0, 1), roll * .55 * a.k).add(HIP); s.x += dx * a.k * .80; s.y += dy * .66; s.z += dz * .62;
          const w = W.clone().applyMatrix4(H), d = w.clone().sub(s), L = d.length(), mx = (LU + LF) * .985; if (L > mx) { s.addScaledVector(d, 1 - mx / L); d.copy(w).sub(s); } const l = Math.max(d.length(), .2), u = d.clone().multiplyScalar(1 / l), al = (LU * LU - LF * LF + l * l) / (2 * l), h = Math.sqrt(Math.max(0, LU * LU - al * al));
          // ひじの向き：外の斜め下へ、軽く張る。伏せると、もう少し外へ。曲がる側の腕は外へ開く
          const pole = new V3(POLE_[0] + .20 * tuck + .30 * clamp(-roll * a.k * 6, 0, 1), POLE_[1] + .10 * tuck, POLE_[2] - .06 * tuck); pole.addScaledVector(u, -pole.dot(u)).normalize(); const e = s.clone().addScaledVector(u, al).addScaledVector(pole, h);
          const f = w.clone().sub(e), up = e.clone().sub(s), n = new V3().crossVectors(up, f), qh = new Q4().setFromRotationMatrix(H), qf = new Q4().setFromAxisAngle(f.clone().normalize(), ROLL_).multiply(qOf(basis(f, n)).multiply(q0f)), qu = qOf(basis(up, n)).multiply(q0u), qc = new Q4().setFromUnitVectors(ax0.clone().applyQuaternion(qh), f.clone().normalize()).multiply(qh);
          rigid(a.bones[0].matrix, qu, E, e); rigid(a.bones[1].matrix, qf, E, e); rigid(a.bones[2].matrix, qc, W, w); a.bones[3].matrix.copy(H);
          // 指
          const g0 = POSE[a.s + '_rest'], g1 = POSE[a.s + '_pull'], use = USE[a.s];
          for (let i = 0; i < 4; i++) { const m = H.clone(), t = use[i] ? ss(clamp(a.on * 1.25 - i * .08, 0, 1)) : 0; for (let j = 0; j < 3; j++) { const to = g0[i][j] + (g1[i][j] - g0[i][j]) * a.pull, ang = 2 * t * (1 - t) * OVER[j] + t * t * to; about(m, J[i][j], nD, ang); const b = a.bones[4 + i * 3 + j].matrix.copy(m), q = j || !AR.scl ? 1 : 1 + (AR.scl[a.s] - 1) * t; if (q !== 1) { const c = J[i][0], d = J[i][1].clone().sub(c), l = d.length(); d.multiplyScalar(1 / l); const k = q - 1, e = c.dot(d); b.multiply(new M4().set(1 + k * d.x * d.x, k * d.x * d.y, k * d.x * d.z, -k * e * d.x, k * d.y * d.x, 1 + k * d.y * d.y, k * d.y * d.z, -k * e * d.y, k * d.z * d.x, k * d.z * d.y, 1 + k * d.z * d.z, -k * e * d.z, 0, 0, 0, 1)); m.multiply(new M4().makeTranslation(d.x * l * k, d.y * l * k, d.z * l * k)); } } }
        }
        out.updateMatrixWorld(true); return B;
      },
      dispose() { bike.object.remove(out); mats.forEach(m => m.dispose()); }
    };
    return B.update(0);
  }
  root.LSXArms = { create };
})(typeof window !== 'undefined' ? window : globalThis);
;
/* LEAN SIXTY のライダー視点を、今のコックピット写真から 3D のバイク（LSX-R1、LX09SP）に差し替える接続コード（three.js r128）

   公開中の版（v352、app.9b4999661f.js）の LSX（nx/js/lsx.js）から呼ばれて動く。速さのために開発側が足した計算（X.fast、X.warm、描く範囲の切りつめ、影の使い回しなど）も、そのまま入っている。
   写真と同じ場所・同じ大きさに映り、伏せ・リーンイン・ブレーキ・切れ角・振動は、今の計算（islPose の HP）をそのまま使う。

   LSX60.load(置き場所, { lite: スマホなら true, bike: 車種の ID, wear: { glove: 'ID', suit: 'ID' } })
        読むもの：（車種）_ride.glb（形）、（車種）_look.bin（焼き付けた質感）、影を落とす役（LSX-R1_far.glb、LX09SP_shadow.glb）、wear/glove-ID.bin と wear/suit-ID.bin（着ているグローブと袖の見た目）と、その形（wear/glove-r.glb など、見た目のファイルが指す 1 つずつ）、lsxr1-arms.js（読み込み済みなら読まない）。lite のときは、影の役のほかは _lite の付いたほう
        別の車種で呼ぶと、前の車種のメモリを返してから読む。いま読み込んである車種は LSX60.cur。3D にする車種は LSX60.ids
   LSX60.use(車種の ID)：その車種を 3D で描けるなら true。読んでいない車種なら false を返し、裏で読み始める（dispose のあとは読み始めない）
   LSX60.dash()：メーターを描く先。R1 は dashR1、MT は dashMT に描いてもらう
   LSX60.mark(MIRU, HP, TKR)：写真を描かないときの後始末。LSX60.draw({…})：景色の上に車体を描く
   LSX60.wear({ glove: 'ID' })：着替え。腕なしにするときは load に { arms: false }

   タンクやカウルには、流れる景色（路面の白線、壁や木、空と雲）が映り込む。写真のタンクに使っていた計算（IGL.tk）をそのまま借り、
   「写真の画素ごとの反射の向き」の代わりに「全方位の向き」を渡して、車体のまわり全部の景色の絵を毎コマ作らせている（mark の TKR と draw の tk がそれ。渡さないときは空の映り込みだけになる）。

   質感（_look.bin）：写真と同じ目の位置から見た光・色・細かい凹凸を、あらかじめ計算して焼いてある。太陽の光と影、流れる景色の映り込み、塗装のツヤは、その場で計算して重ねる。
   LSX60.look（質感の明るさ。既定 1、0 で焼き付け無し）、LSX60.gloss（塗装に映る光の強さ。既定 1）で調整できる。

   LSX60.on = false にすると、いつでも今の写真に戻る（見比べ用）。LSX60.dispose() で、使っていたメモリをすべて返す（また使うときは load から）。 */
(function (root) {
  'use strict';
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x, D = Math.PI / 180, CDN = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/';
  const X = { on: true, ready: false, look: 1 /* 焼き付けた質感の明るさ。0 にすると、焼き付け無しの見た目になる（見比べ用） */, gloss: 1 /* 塗装に映る明るい光の強さ（ツヤ） */, fill: 1.6 /* 空からの光の強さ */, amb: 1.5 /* 部品の日かげの明るさ */, rim: .36 /* スクリーンの縁の明るさ */, pin: .8 /* カウルの内側の青の明るさ */, ids: { 'yzf-r1-2026': 1, 'mt09sp-2024': 1 } /* 3D にする車種。外すと、その車種は写真のまま */, cur: null /* いま読み込んである車種 */, worn: { glove: 'std', suit: 'std' } /* いま着ているグローブとウェアの ID */, want: { glove: 'std', suit: 'std' } /* 着せたい ID（読み込みが終わる前に渡されたものも覚えておく） */, bike: null, arms: null, scene: null };
  X.fast = Object.assign({ sh: 1, env: 1, keep: 1, cut: 1, reg: 1, loop: 24 }, root.__lsf); X.stat = { sh: 0, n: 0, h: 0 };
  const SH4 = () => { const c = T.ShaderChunk.shadowmap_pars_fragment, a = c.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'), b = c.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )'); return a < 0 || b < 0 ? c : c.slice(0, a) + '#elif defined( SHADOWMAP_TYPE_PCF_SOFT )\n vec2 tx = vec2( 1. ) / shadowMapSize, uv = shadowCoord.xy, f = fract( uv * shadowMapSize + .5 ); uv -= f * tx;\n shadow = mix( mix( texture2DCompare( shadowMap, uv, shadowCoord.z ), texture2DCompare( shadowMap, uv + vec2( tx.x, 0. ), shadowCoord.z ), f.x ), mix( texture2DCompare( shadowMap, uv + vec2( 0., tx.y ), shadowCoord.z ), texture2DCompare( shadowMap, uv + tx, shadowCoord.z ), f.x ), f.y );\n' + c.slice(b); };
  /* lsK＝1（焼き付けた光がある所）では、空の映り込みと空の明るさは、あとで 0 を掛けて捨てている。はじめから読まない。塗装のツヤは、流れる景色の絵があるときは、そちらに置き換わる */
  const EV = (s, cc) => { if (!X.fast.env) return s; for (const [a, k] of [['iblIrradiance += getLightProbeIndirectIrradiance(', 'lsK < .996'], ['\tradiance += getLightProbeIndirectRadiance(', 'lsK < .996'], ['clearcoatRadiance += getLightProbeIndirectRadiance(', cc]]) { if (s.split(a).length !== 2) throw new Error('EV ' + a); s = s.replace(a, a[0] === '\t' ? '\tif ( ' + k + ' ) ' + a.slice(1) : 'if ( ' + k + ' ) ' + a); } return s; };
  /* 車種ごとの違い。eye・pitch・pp＝焼き付けに使ったカメラ（目の位置 m、下向きの角度、中心の画素）、box＝カウルの内側の範囲（映り込みをさえぎる）、cap＝給油口まわりに映る光を使うか、metal＝焼いた所の塗装の金属感（null は材質のまま）、
     match＝隠れていた所の色の拾い方（部品の色を見てなめらかに）、nite＝夜に焼き付けた質感を明るくする割合、silver＝銀のメタリック塗装の性格（景色のぼけ、景色の強さ、景色の明暗の移り、粒、影の濃さ、影のやわらかさ、日なたの拡散、日なたの照り）、
     dash＝メーターの絵の 縦÷横 と、表示の高さ÷幅、mir＝後ろの景色のどこをミラーに映すか、slv＝ミラーに映る袖の色、slvz＝その大きさ（1 未満で、内側の下の隅へ寄せて小さくする）、top＝描く範囲の上の余り（m。ミラーの枠がガラスより外へ出ている分） */
  // 映り込みの光を、方角で決める：az 左への角度、el 高さの角度、w・h 横と縦の半分の角度（度）。タンクの肩から D m 先に、こちらを向けて置く
  const lamp = (az, el, w, h, s, D = 3, q = [.2, .93, .88]) => { const r = Math.PI / 180, a = az * r, e = el * r, S = Math.sin, C = Math.cos, W = D * Math.tan(w * r), H = D * Math.tan(h * r); return [[q[0] + D * S(a) * C(e), q[1] + D * S(e), q[2] + D * C(a) * C(e)], [W * C(a), 0, -W * S(a)], [-H * S(e) * S(a), H * C(e), -H * S(e) * C(a)], s]; };
  const LAMP_MT = [lamp(33, 16, 28, 2.8, [.48, .31, 0]), lamp(33, 37, 18, 18, [.95, .18, 0]), lamp(97, 30, 24, 8, [.60, .25, 0])];      // 銀のメタリック：細い光の筋でツヤを、広い光で面のふくらみを見せる
  const BIKES = {
    'yzf-r1-2026': { ride: 'LSX-R1_ride', look: 'LSX-R1_look', far: 'LSX-R1_far', eye: [0, 1.40, .66], pitch: .74, pp: [640, 392], box: [[-.20, .50, .30], [.20, 1.00, 1.42]], cap: 1, metal: .82, lamp: [[[2.1, 1.42, .70], [0, .03, .60], [.05, .13, .14], [.09, .42, 1]], [[2.1, 1.95, .55], [0, -.05, .26], [.05, .07, .10], [.12, .28, 0]], [[0, 2.9, 1.55], [1.3, 0, 0], [0, -.10, .34], [.55, .10, 0]]], dash: [77 / 128, 1 / 1.79], mir: [.172, .52, .42, .74] },
    'mt09sp-2024': { ride: 'LX09SP_ride', look: 'LX09SP_look', far: 'LX09SP_shadow', eye: [0, 1.4613, .4285], pitch: .69019, pp: [640.5, 392], box: [[0, -9, 0], [0, -9, 0]], cap: 0, match: 1, nite: 2.4, metal: .82, silver: [.22, .035, .16, .02, .50, 7, .40, .06], lamp: LAMP_MT, dash: [66 / 106, 66 / 106], mir: [.172, .52, .42, .74], slv: [.70, .70, .73], top: .02 }
  };
  const VER = 'v' + (root.__lsx60 = (root.__lsx60 || 0) + 1) + '-';      // 読み直したときに、前の版の描画プログラムが使い回されないようにする
  let SK = { m: null, b: null, d: null, st: 0, n: 0, w: 0, up: 0 }, RH = 0, RT0 = 0;
  let LK = null, lkC = null, lkW = null, BK = null, IT = {}, url = null, T, cam, spin, tilt, sun, rt, quad, flat, oc, exp = { value: 1 }, envKey = '', envAt = -1e9, mirU = null, DS = null, skyM = null, tq = null, TK = null;      // LK＝車体の質感、IT＝着ているグローブと袖

  /* 車種を足す：車種ごとのファイル（H2R.js など）から呼ぶ。id＝ゲームの車種の ID、name＝モデルの中の名前、spec＝寸法と動き（lsxr1.js の SPEC の形）、entry＝この上の BIKES の形。
     entry にだけある物：coat＝塗装に映る景色の強さ [正面, 斜め]、vmin＝焼いた「空の見える割合」の下限、soft＝黒い部品に当たる日の照りの抑え方（大きいほど抑える）、rimc＝スクリーンの縁の色、face＝メーターを描く関数 (ctx, 幅, 値) */
  X.add = (id, name, spec, entry) => { root.LSXR1.SPEC[name] = Object.assign({ id }, spec); BIKES[id] = entry; X.ids[id] = 1; };
  X.lamp = lamp;
  /* メーターを自分で描く車種なら、描いて true を返す。s＝{ rpm, kmh, gear, trip, bst, ign, abs, oil } */
  X.face = s => { if (!BK || !BK.face || !DS) return false; BK.face(DS.g, DS.c.width, s); return true; };
  /* 針（車種のファイルの face.nd）：毎コマ。数字や表示灯（face.key）が前と同じなら、絵は描き直さない（念のため 1 秒に 1 度は描き直す） */
  X.needle = s => { const n = BK && BK.face && BK.face.nd; if (!n || !DS) return false; n.at(s).forEach((q, i) => { const v = DS.u[i ? 'nB' : 'nA'].value; v.set(q[0], q[1], q[2], v.x > 9e5 ? q[2] : v.z); }); return true; };
  X.same = (s, t) => { const f = BK && BK.face; if (!f || !f.key || !DS) return false; const k = f.key(s); if (k === DS.ky && t - DS.kt < 1000) return true; DS.ky = k; DS.kt = t; return false; };
  X.dbg = () => ({ TK, LK, BK, lamp, T });      // 調整用
  X.tkOn = () => !!(TK && TK.uTkOn.value);      // 流れる景色の映り込みが動いているか（確認用）
  /* この車種を 3D で描けるか。まだ読んでいない車種なら、裏で読み始める（終わるまでは写真のまま）。車種を切り替えたときも、これだけで入れ替わる */
  let busy = null, conf = null, nextId = null;
  X.use = id => { if (!X.on || !X.ids[id] || !BIKES[id]) return false; if (X.ready && X.cur === id) return true; if (conf && nextId !== id && conf.fail !== id) X.pick(id); return false; };
  X.pick = id => { nextId = id; if (!busy) busy = (async () => { while (nextId && !(X.ready && X.cur === nextId)) { const w = nextId; try { await X.load(conf.base, Object.assign({}, conf.opt, { bike: w })); } catch (e) { conf.fail = w; if (nextId === w) nextId = null; } } nextId = null; busy = null; })(); return busy; };
  /* 写真を描かないときの後始末。後ろの景色（RTm）はミラーが画面にあるときだけ描かれるので、代わりに印を付ける。geo.id を変えるのは、写真の描き直し（islWarp）と、写真の外に描き足す袖を止めるため */
  X.mark = (M, HP, K) => {
    Object.assign(M[0], { on: 1, sg: -1, c: [.5, .5], ax: [.1, 0], ay: [0, .1], asp: 2 }); if (BK && !BK.mir) M[0].on = 0; M[1].on = 0; HP.geo.id = 'lsx';
    // 景色の映り込みの計算を、このバイク用に動かす。写真側の絵には何も足さない（mu、mh、マスクが 0）
    if (K && K.gl) { if (!tq) { const c = document.createElement('canvas'); c.width = c.height = 2; tq = { id: X.cur, ok: 1, p: { f0: .1, mu: 0, mh: 0, rw: .006 }, box: [768, 600, 0, 0], nm: { width: 2, height: 4, data: new Uint8Array(32).fill(128) }, mk: c, w: 0, t: null, kt: null }; } K.on = 1; K.q = tq; K.M = [1, 0, 0, 1]; K.O = [0, 0]; K.sc = false; }
  };
  /* 反射の向きの表：横縦が絵の座標、中身が向き（右・上・前）。真上を中心に全方位を円に広げたもの（継ぎ目は真下だけ） */
  function dirs(t) { const w = t.image.width, h = t.image.height, A = t.image.data; for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o += 4) { const x = ((i + .5) / w * 2 - 1) / .985, y = ((j + .5) / h * 2 - 1) / .985, l = Math.hypot(x, y), r = Math.min(l, 1), u = 1 - 2 * r * r, s = Math.sqrt(Math.max(0, 1 - u * u)), k = l > 1e-6 ? s / l : 0; A[o] = x * k; A[o + 1] = u; A[o + 2] = y * k; A[o + 3] = 1; } t.needsUpdate = true; t.ls = 1; }

  /* ---- 材質に足す計算 ---- */
  const GL = `
  uniform sampler2D uTk; uniform float uTkOn, uExpo, uSpD, uAmb; uniform vec3 uRim, uRc; uniform mat3 uBk; uniform vec3 uEb; uniform vec4 uSv, uSs; float lsL = 1., lsGr = 1., lsVs = 1.;
  // ---- 焼き付けた質感（LSX-R1_look.bin）：写真と同じ目の位置から見た、光・地の色・細かい凹凸を、部品の元の位置から引いて貼る
  float lsK = 0., lsV = 1., lsO1 = 0.; vec3 lsA = vec3( 0. ), lsCn = vec3( 0. ); uniform float uLon; uniform vec3 uLk; uniform vec2 uFl;
  #ifdef LS_LOOK
  #if __VERSION__ >= 300
  #define LSL( t, u ) textureLod( t, u, 0. )
  #else
  #define LSL( t, u ) texture2D( t, u )
  #endif
  #ifdef LS_LITE
  #define LS_N LS_NN
  #define LS_SN 9
  #define LS_R 2.6
  #else
  #define LS_N 40
  #define LS_SN 18
  #define LS_R 1.8
  #endif
  uniform sampler2D uL0, uL1, uL2; uniform vec4 uLr, uLa; uniform vec3 uLz, uLm; uniform vec2 uPp; uniform mat3 uV2C, uC2V; varying vec3 vLs;
  vec3 lsN2( vec3 n, vec2 d ) { n.xy += d; float q = dot( n.xy, n.xy ); return q > .98 ? vec3( n.xy * sqrt( .98 / q ), - .1414 ) : vec3( n.xy, - sqrt( 1. - q ) ); }
  void lsLook( const in vec3 G, inout vec3 N, inout vec3 dif, inout float rg, const in float oc ) {
    if ( uLon < .5 || vLs.z < .05 ) return; vec3 n = uV2C * G; vec2 p = uPp + 1067. * vLs.xy / vLs.z; float f = - dot( n, normalize( vLs ) ), l = length( n.xy );
    vec2 p0 = p; p -= n.xy * 1.2 * smoothstep( .45, .95, l ); vec2 e = min( p - uLr.xy, uLr.zw - p ); float w = smoothstep( 0., 14., min( e.x, e.y ) ) * smoothstep( - .03, .05, f );
    #ifdef LS_MATCH
    float l0 = dot( dif, vec3( .3, .59, .11 ) ) / max( oc, .12 ) + .004, kd = 1. - .4 * ( 1. - smoothstep( .045, .145, l0 ) ); vec3 df = dif * kd;      // 焼き付けの無い所の黒も、焼き付けた所と同じ締まり方にする
    if ( w <= 0. ) { dif = df; return; }
    #else
    if ( w <= 0. ) return;
    #endif
    vec2 u = uLa.xy + ( p - uLr.xy ) * uLa.zw; vec4 c = texture2D( uL2, u ), a = texture2D( uL0, u ), b = texture2D( uL1, u ); float k = 1. - smoothstep( .010, .020, vLs.z - uLz.x - c.z * uLz.y );
    #ifdef LS_MATCH      // 奥行きがほとんど同じでも、手前の別の部品の色なら使わない（部品の色と、焼いた地の色の明るさをくらべる）
    float l1 = dot( b.rgb * b.rgb, vec3( .3, .59, .11 ) ) + .004; if ( max( l0, l1 ) > 6. * min( l0, l1 ) ) {      // 印刷の文字などは奥行きの段差がないので、そのまま使う
      float e = 0.; for ( int i = 0; i < 4; i ++ ) { float t = 1.5708 * float( i ) + .4; e = max( e, abs( LSL( uL2, uLa.xy + ( p + 2.5 * vec2( cos( t ), sin( t ) ) - uLr.xy ) * uLa.zw ).z - c.z ) ); } if ( e * uLz.y > .004 ) k = 0.; }
    #endif
    #if defined( LS_MATCH ) && ! defined( LS_SKIN )
    if ( k < .98 ) {      // 写真の位置からは隠れていた所：近くの、同じ奥行き・同じくらいの明るさの地の色の所を、なめらかに平均して借りる（1 点だけ借りると、点々のにじみになる）
      vec3 sa = vec3( 0. ), sb = vec3( 0. ); vec2 sc = vec2( 0. ), sv = vec2( 0. ); float sw = 0.;
      for ( int i = 0; i < LS_N; i ++ ) { float r = 4. * pow( LS_R, floor( float( i ) / 8. ) ), t = .785398 * float( i ) + .4 * floor( float( i ) / 8. ); vec2 q = p + r * vec2( cos( t ), sin( t ) ), g = min( q - uLr.xy, uLr.zw - q ); if ( min( g.x, g.y ) < 2. ) continue; q = uLa.xy + ( q - uLr.xy ) * uLa.zw; vec4 h = LSL( uL2, q );
        float m = 1. - smoothstep( .005 + r * .0005, .011 + r * .0011, abs( vLs.z - uLz.x - h.z * uLz.y ) ); if ( m <= 0. ) continue; vec4 bb = LSL( uL1, q ), aa = LSL( uL0, q ); l1 = dot( bb.rgb * bb.rgb, vec3( .3, .59, .11 ) ) + .004; m *= ( 1. - smoothstep( 1.8, 3.6, max( l0, l1 ) / min( l0, l1 ) ) ) / r;
        sw += m; sa += m * aa.rgb * aa.rgb; sb += m * bb.rgb * bb.rgb; sv += m * vec2( aa.a, bb.a ); sc += m * vec2( h.w, 0. ); }
      float g = smoothstep( .0, .16, sw ); sw = max( sw, 1e-5 ); vec3 oa = a.rgb * a.rgb, ob = b.rgb * b.rgb;
      a = vec4( sqrt( mix( sa / sw, oa, k ) ), mix( sv.x / sw, a.a, k ) ); b = vec4( sqrt( mix( sb / sw, ob, k ) ), mix( sv.y / sw, b.a, k ) ); c = vec4( mix( vec2( .5 ), c.xy, k ), c.z, mix( sc.x / sw, c.w, k ) ); k = mix( g, 1., k );
    }
    #elif ! defined( LS_SKIN )
    if ( k < .5 ) {      // 写真の位置からは隠れていた所：すぐ近くの、同じ奥行きの所の質感を借りる。見つからなければ、焼き付け無しの見た目に戻す
      for ( int i = 0; i < LS_N; i ++ ) { float r = 4. * pow( LS_R, floor( float( i ) / 8. ) ), t = .785398 * float( i ) + .4 * floor( float( i ) / 8. ); vec2 q = p + r * vec2( cos( t ), sin( t ) ), g = min( q - uLr.xy, uLr.zw - q ); if ( min( g.x, g.y ) < 2. ) continue; q = uLa.xy + ( q - uLr.xy ) * uLa.zw; vec4 h = LSL( uL2, q );
        if ( abs( vLs.z - uLz.x - h.z * uLz.y ) < .008 + r * .0009 ) { c = vec4( .5, .5, h.zw ); a = LSL( uL0, q ); b = LSL( uL1, q ); k = 1.; break; } }
    }
    #else
    k *= 1. - vFi;      // 手と腕：隠れていた所は借りない（ちがう部品の色を拾うため）。レバーに掛けて動いた指は、焼いたときの影が合わなくなるので、動いた分だけ部品の色に戻す
    #endif
    #ifdef LS_MATCH
    dif = df;
    #endif
    w *= k; if ( w <= 0. ) return; lsK = w; lsA = a.rgb * a.rgb * uLm.x; lsV = b.a; lsO1 = c.w * c.w * uLm.y;
    #ifdef LS_NB      // グローブと袖の見た目は R1 の上で焼いてあるので、青いカウルの照り返し（指の内側など）を取り除く
    { vec3 q = b.rgb * b.rgb + .006, t = lsA / q; t.b = min( t.b, 1.12 * max( t.r, t.g ) ); lsA = t * q; }
    #endif
    vec2 d = c.xy * 2. - 1.; d *= abs( d ) * uLm.z * w; n = normalize( n );
    #if defined( LS_COAT ) && defined( LS_MATCH )
    { vec2 gq = uPp + 1067. * vLs.xy / vLs.z; float o = exp2( ceil( log2( max( .7 * length( fwidth( gq ) ), .6 ) ) ) ); gq = floor( gq / o ); lsGr = 1. + uSv.w * w * ( fract( sin( dot( gq, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - .5 ) * 2.; }
    #endif
    #if defined( LS_COAT ) && defined( LS_MATCH )
    lsVs = mix( lsV, mix( texture2D( uL1, u, 4. ).a, texture2D( uL1, u, 5. ).a, .5 ), w * smoothstep( .5, 1., k ) );
    #endif
    #ifdef LS_COAT
    #ifdef LS_MATCH      // 面の向きのずれは、いまの面と同じ点の値を、ぼかさずに引く（ならした値だと、三角形の継ぎ目で映り込みの縁がぎざつく）
    vec2 g = mix( vec2( .5 ), LSL( uL2, uLa.xy + ( p0 - uLr.xy ) * uLa.zw ).xy, smoothstep( .5, 1., k ) ) * 2. - 1.;
    #else
    vec2 g = texture2D( uL2, u, 1.5 ).xy * 2. - 1.;
    #endif
    g *= abs( g ) * uLm.z * w; lsCn = normalize( mix( G, uC2V * lsN2( n, g ), w ) );      // 塗装の映り込みは、少しならした向きで（縁がざらつかない）
    #endif
    N = normalize( mix( N, uC2V * lsN2( n, d ), w ) ); dif = mix( dif, b.rgb * b.rgb, w ); rg = mix( rg, a.a, w ); }
  #endif
  vec2 lsU( vec3 d ) { float r = sqrt( max( .5 - .5 * d.y, 0. ) ), l = length( d.xz ); return .5 + .4925 * r * ( l > 1e-4 ? d.xz / l : vec2( 0. ) ); }
  float lsS( vec3 p, vec3 d, vec3 c, float r ) { vec3 q = c - p; float a = dot( q, d ); if ( a <= 0. ) return 0.; return .9 * ( 1. - smoothstep( r * .25, r * 1.8, sqrt( max( dot( q, q ) - a * a, 0. ) ) ) ); }
  // 乗り手の頭・胴・腕が、空や景色をさえぎる割合
  float lsO( vec3 p, vec3 d ) { vec3 h = uEb; float o = max( lsS( p, d, h + vec3( 0., .03, -.06 ), .15 ), max( lsS( p, d, h + vec3( 0., -.27, -.20 ), .19 ), lsS( p, d, h + vec3( 0., -.52, -.30 ), .19 ) ) );
  #ifndef LS_LITE
    for ( int i = 0; i < 2; i ++ ) { float k = i == 0 ? 1. : -1.; o = max( o, max( max( lsS( p, d, h + vec3( k * .24, -.36, 0. ), .06 ), lsS( p, d, h + vec3( k * .27, -.50, .08 ), .055 ) ), lsS( p, d, h + vec3( k * .27, -.49, .22 ), .05 ) ) ); }
  #endif
    return o; }
  // 映り込みの先が、コックピットの中（カウルの内側どうし）に当たるか
  uniform vec3 uB0, uB1; uniform float uCap; uniform vec2 uCo; uniform float uSf;
  float lsB( vec3 p, vec3 d ) { vec3 v = 1. / ( d + vec3( 1e-5 ) ), a = ( uB0 - p ) * v, b = ( uB1 - p ) * v, n = min( a, b ), x = max( a, b ); float t = max( n.x, max( n.y, n.z ) ), u = min( x.x, min( x.y, x.z ) ); return smoothstep( .0, .05, t ) * smoothstep( 0., .06, u - t ); }
  // 塗装のツヤ：空の明るい切れ目を四角い光として置き、反射の向きから直に映す。車体が傾いても光は立ったままなので、映り込みは面の上をすべる
  vec2 lsQ( vec3 p, vec3 d, vec3 c, vec3 u, vec3 w ) { vec3 m = cross( u, w ); float k = dot( d, m ); if ( abs( k ) < 1e-4 ) return vec2( 9. ); float t = dot( c - p, m ) / k; if ( t <= 0. ) return vec2( 9. ); vec3 q = p + d * t - c; return vec2( dot( q, u ) / dot( u, u ), dot( q, w ) / dot( w, w ) ); }
  float lsR( vec2 a, float s ) { vec2 w = min( fwidth( a ), vec2( 4. ) ), e = ( 1. - smoothstep( vec2( 1. - s ) - w, vec2( 1. ) + w, abs( a ) ) ) / ( 1. + w ); return e.x * e.y; }      // w＝1 画素ぶんの幅。細かすぎる所は、ぎざぎざにせず薄くにじませる
  float lsRr( vec2 a, float s ) { vec2 q = max( abs( a ) - .5, 0. ) * 2.; float l = length( q ), w = min( length( fwidth( a ) ), 4. ); return ( 1. - smoothstep( 1. - s - w, 1. + w, l ) ) / ( 1. + w * w ); }
  uniform vec3 uGl;      // x, y＝世界の真上（車体から見た右・上）、z＝強さ
  uniform vec3 uGc[ 3 ], uGu[ 3 ], uGw[ 3 ], uGs[ 3 ];      // 光の四角（左側の分。右は左右を返す）：中心、横の半分、縦の半分、（ふちのぼけ・強さ・窓の桟の有無）
  float lsG( vec3 p, vec3 d, float up ) { if ( uGl.z <= 0. ) return 0.; mat2 r = mat2( uGl.y, uGl.x, - uGl.x, uGl.y ); p.xy = r * p.xy; d.xy = r * d.xy; if ( d.x < 0. ) { p.x = - p.x; d.x = - d.x; } float s = 0.;
    for ( int i = 0; i < 3; i ++ ) { vec2 a = lsQ( p, d, uGc[ i ], uGu[ i ], uGw[ i ] ); s += uGs[ i ].y * lsR( a, uGs[ i ].x ) * mix( 1., smoothstep( .04, .10, abs( a.x - .12 ) ), uGs[ i ].z ); }
    return uGl.z * smoothstep( .12, .40, up ) * s; }
  // 給油口の前の坂に映る、斜めの光。車体が傾くと少しだけ横へすべる
  float lsF( vec3 p, vec3 d, float up ) { if ( uGl.z * uCap <= 0. ) return 0.; p.x -= .12 * uGl.x; vec2 a = lsQ( p, d, vec3( - .150, 1.115, 1.70 ), vec3( .034, .024, 0. ), vec3( .038, - .034, 0. ) ); return uGl.z * step( .2, d.z ) * smoothstep( .5, .8, up ) * ( .30 * lsRr( a, .16 ) * ( .72 + .28 * a.y ) + .30 * lsRr( lsQ( p, d, vec3( .215, 1.125, 1.68 ), vec3( .013, .003, 0. ), vec3( - .035, .052, 0. ) ), .6 ) + .30 * lsRr( lsQ( p, d, vec3( - .235, 1.125, 1.68 ), vec3( .013, - .003, 0. ), vec3( .035, .052, 0. ) ), .6 ) ); }
  vec4 lsT( vec3 n, vec3 v, vec3 vp, float b ) { vec3 d = normalize( uBk * reflect( - v, n ) ); vec2 u = lsU( d ); vec4 c; b = min( b + .30 * length( fwidth( d ) ), .30 );      // 丸みのきつい所は、映り込みをぼかして、ざらつきを消す
    if ( b < .006 ) c = texture2D( uTk, u ); else { vec2 e = vec2( b, - b ) * .11; c = .25 * ( texture2D( uTk, u + e.xx ) + texture2D( uTk, u + e.xy ) + texture2D( uTk, u + e.yx ) + texture2D( uTk, u + e.yy ) ); }
    vec3 e = c.rgb * uExpo; e = 1.3 * e / ( 1. + .95 * e ) / uExpo; vec3 p = uEb - uBk * vp; float o = 1. - lsV; if ( lsK < .99 ) o = mix( max( .86 * lsO( p, d ), .92 * lsB( p, d ) ), o, lsK ); return vec4( e * ( 1. - o ) + lsK * lsO1 * uLk, c.a ); }
  // 銀のメタリック用：景色を広くぼかして映す（くっきり映すと、銀の上では色の切れ端に見える）
  #if defined( LS_COAT ) && defined( LS_MATCH )
  vec4 lsTs( vec3 n, vec3 v, vec3 vp, float b ) { vec3 d = normalize( uBk * reflect( - v, n ) ); vec2 u = lsU( d ); vec4 c = texture2D( uTk, u ) * .10;
    for ( int i = 0; i < 9; i ++ ) { float t = 2.39996 * float( i ) + .6, r = b * .5 * sqrt( ( float( i ) + 1. ) / 9. ); vec2 q = u + r * vec2( cos( t ), sin( t ) ), k = q - .5; float l = length( k ); if ( l > .49 ) q = .5 + k * .49 / l; c += texture2D( uTk, q ) * .10; }
    vec3 e = c.rgb * uExpo; e = 1.3 * e / ( 1. + .95 * e ) / uExpo; vec3 p = uEb - uBk * vp; float o = 1. - lsV; if ( lsK < .99 ) o = mix( .86 * lsO( p, d ), o, lsK ); return vec4( e * ( 1. - o ) + .22 * lsK * lsO1 * uLk, c.a ); }
  #endif
  `;
  const SPEC = 'material.specularRoughness, maxMipLevel );';
  function hook(M, key, fn, lk, pal) {
    if (M.userData.ls) return; M.userData.ls = 1; const fk = fn === silver ? '-g' : ''; const d = '#define LS_NN ' + X.fast.loop + '\n' + (X.lite ? '#define LS_LITE\n' : '') + (lk ? '#define LS_LOOK\n' + (lk.skin ? '#define LS_SKIN\n' + (BIKES[X.cur].match ? '#define LS_NB\n' : '') : BIKES[X.cur].match ? '#define LS_MATCH\n' : '') : '') + (key === 'cp' ? '#define LS_MATCH\n#define LS_SN ' + (X.lite ? 9 : 18) + '\n' : '') + (key === 'paint' ? '#define LS_COAT\n' : key === 'panel' ? '#define LS_PANEL\n' : '') + (pal ? 'varying vec3 vCol, vMt;\n' : '') + (lk && lk.skin ? 'varying float vFi;\n' : '');
    M.onBeforeCompile = c => {
      Object.assign(c.uniforms, TK); c.fragmentShader = c.fragmentShader.replace('#include <common>', '#include <common>\n' + d + GL); if (X.fast.sh) c.fragmentShader = c.fragmentShader.replace('#include <shadowmap_pars_fragment>', SH4()); if (BIKES[X.cur].match && (key === 'cp' || lk && !lk.skin && fn !== silver)) softShadow(c, '.92', '4.5');
      if (key === 'cp') c.fragmentShader = c.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = vec3( vColor.b * vColor.b );').replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n lsK = 1.; lsV = .3 * vColor.r; lsA = vec3( .98, .986, 1.034 ) * .6 * vColor.g * vColor.g;');
      if (lk) {
        Object.assign(c.uniforms, lk.u); c.vertexShader = c.vertexShader.replace('#include <common>', '#include <common>\n uniform mat4 uCan; varying vec3 vLs;' + (lk.skin ? ' attribute vec3 aRest; attribute float aFi; uniform float uFi; varying float vFi;' : '')).replace('#include <begin_vertex>', '#include <begin_vertex>\n vLs = ( uCan * vec4( ' + (lk.skin ? 'aRest' : 'position') + ', 1. ) ).xyz;' + (lk.skin ? ' vFi = aFi * uFi;\n#ifdef USE_COLOR\n vColor.r = mix( vColor.r, max( vColor.r, .85 ), vFi );\n#endif' : ''));
        c.fragmentShader = c.fragmentShader.replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n lsLook( geometryNormal, normal, diffuseColor.rgb, roughnessFactor, vColor.r );' + (key === 'paint' ? '\n metalnessFactor = mix( metalnessFactor, ' + (BIKES[X.cur].metal === null ? 'metalnessFactor' : BIKES[X.cur].metal.toFixed(3)) + ', lsK ); lsV = mix( 1., max( lsV, ' + (BIKES[X.cur].vmin === undefined ? .5 : BIKES[X.cur].vmin).toFixed(3) + ' ), lsK );' : '') + '\n #ifdef CLEARCOAT\n if ( lsK > 0. ) clearcoatNormal = ' + (key === 'paint' ? 'lsCn' : 'normal') + ';\n #endif');
      }
      if (pal) {      // 色は、品物の表から頂点ごとに付けたもの。vMt＝つや・金属・陰り
        c.vertexShader = c.vertexShader.replace('#include <common>', '#include <common>\n attribute vec3 aCol, aMt; varying vec3 vCol, vMt;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vCol = aCol; vMt = aMt;');
        c.fragmentShader = c.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= vCol * vColor.r * vMt.z;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMt.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMt.y;').replace('roughnessFactor, vColor.r );', 'roughnessFactor, vColor.r ); lsA *= vMt.z;');
      }
      fn(c);
    };
    { const bk = X.cur; M.customProgramCacheKey = () => 'lsx60-' + VER + bk + X.fast.sh + X.fast.env + X.fast.loop + key + fk + (X.lite ? '-l' : '') + (lk ? lk.skin ? '-s' : '-k' : '') + (pal ? '-p' : ''); }
  }
  const maps = (f, cc) => c => { c.fragmentShader = c.fragmentShader.replace('#include <lights_fragment_maps>', f(EV(T.ShaderChunk.lights_fragment_maps, cc || 'lsK < .996'))); };
  /* 塗装：クリアの層に景色を映す。映る景色の明るさは、下の塗装の色にも少し混ぜる（日なたと日陰の移り変わり） */
  const paint = c => { maps(s => s + `
    #ifdef CLEARCOAT
    if ( uTkOn > 0. ) { float k = pow( 1. - clamp( dot( geometry.clearcoatNormal, geometry.viewDir ), 0., 1. ), 5. ); vec4 t = lsT( geometry.clearcoatNormal, geometry.viewDir, vViewPosition, .03 * k + .004 ); clearcoatRadiance = mix( clearcoatRadiance, t.rgb * ( ( uCo.x + uCo.y * k ) / ( .04 + .96 * k ) ) * mix( smoothstep( .20, .78, vColor.r ), 1., lsK ), uTkOn ); lsL = mix( 1., clamp( t.a, .35, 1.35 ), .42 * uTkOn ); radiance *= lsL; }
    else clearcoatRadiance *= mix( 1., lsV, lsK ) * uCo.x / .09;
    if ( uGl.z > 0. ) { float k = pow( 1. - clamp( dot( geometry.clearcoatNormal, geometry.viewDir ), 0., 1. ), 5. ); vec3 d = normalize( uBk * reflect( - geometry.viewDir, geometry.clearcoatNormal ) ), p = uEb - uBk * vViewPosition; float o = lsV; if ( lsK < .99 ) o = mix( ( 1. - max( lsO( p, d ), lsB( p, d ) ) ) * smoothstep( .20, .78, vColor.r ), o, lsK ); float up = ( uBk * geometry.clearcoatNormal ).y; clearcoatRadiance += uLk * ( lsG( p, d, up ) * o + lsF( p, d, up ) ) * ( 1. + 1.5 * k ) / ( .04 + .96 * k ); }
    #endif
    radiance *= 1. - lsK; iblIrradiance *= 1. - lsK;`, 'uTkOn < .999')(c); c.fragmentShader = c.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= lsL; reflectedLight.indirectDiffuse *= lsL; reflectedLight.indirectDiffuse += .85 * lsK * lsL * uLk * lsA;'); };
  /* やわらかい影：影の境を半径 r（影の地図の画素）でぼかし、濃さを st 倍にする。細い配線などの影が、くっきりした切れ端に見えないようにする */
  const softShadow = (c, st, r) => { c.fragmentShader = c.fragmentShader.replace('#include <lights_fragment_begin>', T.ShaderChunk.lights_fragment_begin.replace(/getShadow\( directionalShadowMap\[ i \][^;]*?vDirectionalShadowCoord\[ i \] \)/, 'lsSh( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, vDirectionalShadowCoord[ i ] )')).replace('void main() {', `
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    float lsSh( sampler2D m, vec2 s, float b, vec4 c ) { vec3 q = c.xyz / c.w; if ( q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1. || q.z > 1. ) return 1.; q.z += b * 3.; float o = 0.; for ( int i = 0; i < LS_SN; i ++ ) { float t = 2.39996 * float( i ), r = ${r} / 2048. * sqrt( ( float( i ) + .5 ) / float( LS_SN ) ); o += texture2DCompare( m, q.xy + r * vec2( cos( t ), sin( t ) ), q.z ); } return mix( 1. - ${st}, 1., o / float( LS_SN ) ); }
    #endif
    void main() {`); };
  /* 銀のメタリック塗装：日なたと影の差をやわらげ、景色はぼかして映し、折れ線の照りと細かい粒で見せる */
  const silver = c => {
    softShadow(c, 'uSs.x', 'uSs.y');
    maps(s => s + `
    #ifdef CLEARCOAT
    { float k = pow( 1. - clamp( dot( geometry.clearcoatNormal, geometry.viewDir ), 0., 1. ), 5. );
    if ( uTkOn > 0. ) { vec4 t = lsTs( geometry.clearcoatNormal, geometry.viewDir, vViewPosition, uSv.x ); clearcoatRadiance = mix( clearcoatRadiance, t.rgb * ( ( uSv.y + .12 * k ) / ( .04 + .96 * k ) ) * mix( smoothstep( .20, .78, vColor.r ), 1., lsK ), uTkOn ); lsL = mix( 1., clamp( t.a, .35, 1.35 ), uSv.z * uTkOn ); radiance *= lsL; }
    else clearcoatRadiance *= mix( 1., lsV, lsK );
    if ( uGl.z > 0. ) { vec3 d = normalize( uBk * reflect( - geometry.viewDir, geometry.clearcoatNormal ) ), p = uEb - uBk * vViewPosition; float o = lsVs; if ( lsK < .99 ) o = mix( ( 1. - lsO( p, d ) ) * smoothstep( .20, .78, vColor.r ), o, lsK ); clearcoatRadiance += .10 * uLk * lsG( p, d, ( uBk * geometry.clearcoatNormal ).y ) * o * ( 1. + 1.5 * k ) / ( .04 + .96 * k ); } }
    #endif
    radiance *= 1. - lsK; iblIrradiance *= 1. - lsK;`, 'uTkOn < .999')(c); c.fragmentShader = c.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= lsL * uSs.z; reflectedLight.directSpecular *= uSs.w * lsGr; reflectedLight.indirectDiffuse *= lsL; reflectedLight.indirectDiffuse += .85 * lsK * lsL * lsGr * uLk * lsA;'); };
  /* そのほかの部品：樹脂は空の映り込みを弱め（カウルの内側が白く透けて見えるのを防ぐ）、みがいた金属には景色を映す */
  const parts = c => { maps(s => s.replace(SPEC, SPEC.replace(' );', ' ) * mix( mix( .15, uSpD, smoothstep( .35, .92, vColor.r ) ), 1., metalnessFactor );')) + `
    float lsMg = 0.; vec3 lsMr = vec3( 0. );
    if ( uTkOn > 0. ) { float g = metalnessFactor * ( 1. - smoothstep( .28, .62, material.specularRoughness ) ) * .8 * uTkOn; if ( g > .01 ) { lsMr = lsT( geometry.normal, geometry.viewDir, vViewPosition, material.specularRoughness ).rgb * 1.15; lsMg = g; radiance = mix( radiance, lsMr, g ); } }
    radiance = mix( radiance, vec3( dot( radiance, vec3( .3, .59, .11 ) ) ), .8 * metalnessFactor );      // みがいた金属は、空の青に染まりすぎないようにする
    iblIrradiance = mix( iblIrradiance, vec3( dot( iblIrradiance, vec3( .3, .59, .11 ) ) ), .65 ) * uAmb;      // 黒い部品が空の青に染まりすぎないようにする
    radiance *= 1. - lsK; iblIrradiance *= 1. - lsK;`)(c);
    // 焼き付けた光。みがいた金属は、その半分を動く景色の映り込みに替える
    c.fragmentShader = c.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directSpecular *= mix( mix( .03, .5, smoothstep( .05, .7, mix( vColor.r, lsV, lsK ) ) ), 1., metalnessFactor );\n #ifdef LS_MATCH\n { float q = ( 1. - metalnessFactor ) * ( 1. - smoothstep( .03, .12, dot( diffuseColor.rgb, vec3( .3, .59, .11 ) ) ) ); reflectedLight.directDiffuse *= 1. - .40 * q; reflectedLight.directSpecular *= 1. - .62 * q; reflectedLight.directSpecular /= 1. + 1.1 * metalnessFactor * reflectedLight.directSpecular; reflectedLight.directSpecular /= 1. + uSf * ( 1. - metalnessFactor ) * reflectedLight.directSpecular; }\n #endif\n #ifdef LS_PANEL\n reflectedLight.directSpecular /= 1. + 9. * ( 1. - metalnessFactor ) * reflectedLight.directSpecular;\n #endif\n reflectedLight.indirectDiffuse += lsK * uLk * lsA * ( 1. - .5 * lsMg ); reflectedLight.indirectSpecular += lsK * .5 * lsMg * lsMr * material.specularColor;'); };
  const cloth = c => { maps(s => s + `
    float lsMg = 0.; vec3 lsMr = vec3( 0. );
    if ( uTkOn > 0. ) { float g = metalnessFactor * ( 1. - smoothstep( .28, .62, material.specularRoughness ) ) * .8 * uTkOn; if ( g > .01 ) { lsMr = lsT( geometry.normal, geometry.viewDir, vViewPosition, material.specularRoughness ).rgb * 1.15; lsMg = g; } }
    radiance = mix( radiance, vec3( dot( radiance, vec3( .3, .59, .11 ) ) ), .75 ) * mix( .55, 1., metalnessFactor ); iblIrradiance = mix( iblIrradiance, vec3( dot( iblIrradiance, vec3( .3, .59, .11 ) ) ), .75 ) * uAmb;
    #ifdef CLEARCOAT
    clearcoatRadiance = vec3( dot( clearcoatRadiance, vec3( .3, .59, .11 ) ) ) * .3 * ( 1. - lsK );
    #endif
    radiance *= 1. - lsK; iblIrradiance *= 1. - lsK;
    #ifdef LS_SKIN
    if ( vFi > 0. ) { vec3 L = vec3( .3, .59, .11 ); float dk = 1. - smoothstep( .012, .09, dot( diffuseColor.rgb, L ) ), e = 3.1416 * uFl.x * dot( uLk, L ) * mix( .55, 1., .5 + .5 * ( uBk * geometry.normal ).y ), r = e / max( dot( iblIrradiance, L ), 1e-5 ); iblIrradiance *= mix( 1., r * ( 1. + uFl.y * dk ), vFi ); r = mix( 1., min( r, 1. ), vFi ); radiance *= r;
    #ifdef CLEARCOAT
    clearcoatRadiance *= r;
    #endif
    }
    #endif`)(c); c.fragmentShader = c.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directSpecular *= mix( .42, 1., metalnessFactor ); reflectedLight.directSpecular /= 1. + 1.6 * ( 1. - metalnessFactor ) * reflectedLight.directSpecular; reflectedLight.directDiffuse *= .85; reflectedLight.indirectDiffuse += lsK * uLk * lsA * ( 1. - .5 * lsMg ); reflectedLight.indirectSpecular += lsK * .5 * lsMg * lsMr * material.specularColor;'); };
  /* スクリーンの縁：透明な板の丸い切り口。まわりの光を集めて明るく見える。こちらを向いた所に白い線が走り、端へ行くほど暗い */
  const rim = c => { c.fragmentShader = c.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n { vec3 v = normalize( vViewPosition ); float k = clamp( dot( normal, normalize( v + vec3( - .10, .34, 0. ) ) ), 0., 1. ); vec3 c = mix( vec3( .10, .11, .17 ), vec3( .62, .64, .76 ), smoothstep( .12, .40, k ) ); c = mix( c, vec3( .20, .21, .30 ), smoothstep( .50, .66, k ) ); c = mix( c, vec3( 1.10, 1.11, 1.18 ), smoothstep( .84, .96, k ) ); totalEmissiveRadiance += c * uRc * uRim * ( .45 + .8 * diffuseColor.rgb / .42 ); }'); };      // 磨いたアクリルの縁：明るい線と暗い線が並んで見える
  /* スクリーン：透明な板。縁に近いほど、わずかに暗く色が付く。映り込みは、透け具合と関係なく上に乗せる */
  const glass = c => {
    c.vertexShader = c.vertexShader.replace('#include <common>', '#include <common>\n attribute vec2 uv; varying vec2 vLs;'.replace('attribute vec2 uv; ', '')).replace('#include <begin_vertex>', '#include <begin_vertex>\n vLs = uv;');
    c.fragmentShader = c.fragmentShader.replace('void main() {', 'varying vec2 vLs;\nvoid main() {').replace('#include <tonemapping_fragment>', `
      float lsE = 1. - vLs.x, lsA = .035 + .15 * lsE * lsE * lsE + .05 * ( 1. - smoothstep( 0., .5, vLs.y ) ); vec3 lsN = inverseTransformDirection( reflect( - geometry.viewDir, geometry.normal ), viewMatrix );
      gl_FragColor = vec4( ( reflectedLight.directSpecular + reflectedLight.indirectSpecular * mix( .12, 1.5, smoothstep( - .05, .25, lsN.y ) ) ), 1. );
      #include <tonemapping_fragment>
      gl_FragColor.rgb *= .85; gl_FragColor = vec4( gl_FragColor.rgb + vec3( .020, .024, .032 ) * lsA, clamp( lsA + .4 * max( gl_FragColor.r, gl_FragColor.b ), 0., 1. ) );`).replace('#include <premultiplied_alpha_fragment>', '');
  };

  /* ---- 焼き付けた質感のファイル：見出し（JSON）＋ WebP。グローブと袖のファイルには、モデル（GLB）も入っている。読んだあと、描画のときに 3 枚の絵へ詰め直す ---- */
  const CAN = b => { const s = Math.sin(b.pitch), c = Math.cos(b.pitch), y = b.eye[1], z = b.eye[2]; return new T.Matrix4().set(-1, 0, 0, 0, 0, -c, -s, c * y + s * z, 0, -s, c, s * y - c * z, 0, 0, 0, 1); };      // バイクの座標 → 焼いたときのカメラ（右・下・奥 m）
  async function lookLoad(u) {
    try {
      const b = await new Promise((ok, ng) => { const l = new T.FileLoader(); l.setResponseType('arraybuffer'); l.load(u, ok, undefined, ng); }), v = new DataView(b); if (v.getUint32(0, true) !== 0x4c58534c) return null; const n = v.getUint32(4, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))); let o = 8 + n; h.img = {}; h.u = { uLon: { value: 0 }, uL0: { value: null }, uL1: { value: null }, uL2: { value: null }, uLm: { value: new T.Vector3(h.amax, h.lmax, h.nmax) } };
      const dec = async q => { try { return await createImageBitmap(q, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch (e) { return await new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ng; i.src = URL.createObjectURL(q); }); } };
      await Promise.all(h.parts.map(([k, z]) => { if (k === 'glb') { h.glb = b.slice(o, o + z); o += z; return 0; } if (b.cv && b.cv[k]) { h.img[k] = b.cv[k]; o += z; return 0; } const q = new Blob([new Uint8Array(b, o, z)], { type: 'image/webp' }); o += z; return dec(q).then(i => { h.img[k] = i; }); })); if (b.cvp) h.pal = b.cvp; h.step = 0; h.rt = []; h.use = []; return h;
    } catch (e) { return null; }
  }
  /* 1 コマに 1 枚ずつ詰める（一度にやると、その 1 コマだけ長く止まるため） */
  function lookPack(R, LK) {
    const z = Math.min(1, R.capabilities.maxTextureSize / LK.size[0]), W = Math.floor(LK.size[0] * z), H = Math.floor(LK.size[1] * z); if (!LK.tx) { LK.tx = {}; LK.sc = new T.Scene(); LK.q = new T.Mesh(new T.PlaneGeometry(2, 2)); LK.q.frustumCulled = false; LK.sc.add(LK.q); }
    const tx = k => { if (!LK.tx[k]) { const t = LK.tx[k] = new T.Texture(LK.img[k]); t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; } return { value: LK.tx[k] }; }, f = ['vec4( texture2D( a, v ).rgb, texture2D( g, v * .5 ).g )', 'vec4( texture2D( b, v ).rgb, texture2D( g, vec2( .5 + v.x * .5, v.y * .5 ) ).g )', 'vec4( v.y < s ? vec2( texture2D( n, vec2( v.x, .5 * v.y / s ) ).g, texture2D( n, vec2( v.x, .5 + .5 * v.y / s ) ).g ) : vec2( texture2D( m, vec2( v.x, .5 * ( v.y - s ) / max( 1. - s, 1e-5 ) ) ).g, texture2D( m, vec2( v.x, .5 + .5 * ( v.y - s ) / max( 1. - s, 1e-5 ) ) ).g ), texture2D( d, v ).g, texture2D( g, vec2( v.x * .5, .5 + v.y * .5 ) ).g )'][LK.step];
    const M = new T.ShaderMaterial({ uniforms: LK.step === 0 ? { a: tx('amb'), g: tx('gray') } : LK.step === 1 ? { b: tx('base'), g: tx('gray') } : { g: tx('gray'), n: tx('nrm'), m: tx(LK.img.nrm2 ? 'nrm2' : 'nrm'), d: tx('depth'), s: { value: LK.split } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 v;uniform sampler2D a,b,g,d,n,m;uniform float s;void main(){gl_FragColor=' + f + ';}', depthTest: false, depthWrite: false, blending: T.NoBlending, toneMapped: false });
    const t = new T.WebGLRenderTarget(W, H, { minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true, depthBuffer: false, stencilBuffer: false }); t.texture.anisotropy = X.lite ? 2 : 4; LK.q.material = M; const c = R.getRenderTarget(); R.setRenderTarget(t); R.render(LK.sc, oc); R.setRenderTarget(c); M.dispose(); LK.rt.push(t); LK.u['uL' + LK.step].value = t.texture;
    if (++LK.step === 3) { for (const k in LK.tx) LK.tx[k].dispose(); for (const k in LK.img) if (k !== 'sleeve' && LK.img[k].close) LK.img[k].close(); LK.img = LK.tx = null; LK.q.geometry.dispose(); }
  }
  /* 部品ごとの、焼き付けの置き場所。g＝車体（body）・ハンドル（steer）、腕は左右（L・R） */
  const FI = { L: { value: 0 }, R: { value: 0 } };      // 指をレバーに掛けている割合（左右）
  function lookOf(LK, g, o, skin) { if (!LK) return null; const q = LK.groups[g], W = LK.size[0], H = LK.size[1], r = q.reg, a = q.at, u = { uCan: { value: new T.Matrix4() }, uLr: { value: new T.Vector4(r[0], r[2], r[1], r[3]) }, uLa: { value: new T.Vector4(a[0] / W, a[1] / H, a[2] / (r[1] - r[0]) / W, a[3] / (r[3] - r[2]) / H) }, uLz: { value: new T.Vector3(q.z[0], q.z[1] - q.z[0], 0) }, uPp: { value: new T.Vector2(...(skin ? BIKES['yzf-r1-2026'] : BK).pp) } }; if (skin) { u.uFi = FI[g]; u.uV2C = { value: new T.Matrix3() }; u.uC2V = { value: new T.Matrix3() }; } LK.use.push({ o, u, skin, g }); return { u: Object.assign({}, LK.u, u), skin }; }
  /* 組み立てが終わった直後の位置を「元の位置」として覚える。腕は、焼いたときの構え（ファイルに入っている骨の行列）での形を 1 点ずつ計算しておく */
  function lookRest(LK, model) {
    const inv = new T.Matrix4(); if (model) { model.updateMatrixWorld(true); inv.copy(model.matrixWorld).invert(); } const M = new T.Matrix4(), p = new T.Vector3(), q = new T.Vector3(), r = new T.Vector3();
    for (const { o, u, skin, g: sd } of LK.use) {
      if (!skin) { u.uCan.value.copy(lkC).multiply(inv).multiply(o.matrixWorld); continue; } u.uCan.value.copy(lkW);
      const g = o.geometry, P = g.attributes.position, J = g.attributes.skinIndex, w = g.attributes.skinWeight, n = P.count, A = new Float32Array(n * 3), Fi = new Float32Array(n), last = sd === 'R' ? 9 : 15, k = P.normalized ? 1 / (P.array instanceof Int16Array ? 32767 : 127) : 1, B = o.skeleton.bones.map(b => { const a = LK.pose[sd][LK.pose.bones.indexOf(b.name)]; return new T.Matrix4().set(...a, 0, 0, 0, 1); });
      for (let i = 0; i < n; i++) { p.set(P.getX(i) * k, P.getY(i) * k, P.getZ(i) * k).applyMatrix4(o.bindMatrix); r.set(0, 0, 0); let s = 0; const a = [w.getX(i), w.getY(i), w.getZ(i), w.getW(i)], b = [J.getX(i), J.getY(i), J.getZ(i), J.getW(i)]; for (let c = 0; c < 4; c++) if (a[c] > 0) { r.addScaledVector(q.copy(p).applyMatrix4(B[b[c]]), a[c]); s += a[c]; if (b[c] > 3 && b[c] <= last) Fi[i] += a[c]; } Fi[i] /= s; A[i * 3] = r.x / s; A[i * 3 + 1] = r.y / s; A[i * 3 + 2] = r.z / s; }
      const h = new T.BufferGeometry(); for (const c in g.attributes) h.setAttribute(c, g.attributes[c]); h.setIndex(g.index); h.setAttribute('aRest', new T.BufferAttribute(A, 3)); h.setAttribute('aFi', new T.BufferAttribute(Fi, 1)); o.geometry = h;
    }
  }

  /* ---- グローブと袖（ツナギ・ジャケット）。品物ごとの見た目＝wear/glove-ID.bin と wear/suit-ID.bin、形＝wear/glove-r.glb など 4 つ（見た目のファイルの geo が指す。同じ形の品物どうしで使い回す）。スマホ用はどれも末尾に _lite
     形：glove-r（筒つき。袖の上にかぶさる）、glove-t（手首まで。袖の中に入る）、suit-sl（革ツナギ）、suit-jp（布のジャケット）。どの組み合わせでも着られる ---- */
  const buf = u => new Promise((ok, ng) => { const l = new T.FileLoader(); l.setResponseType('arraybuffer'); l.load(u, ok, undefined, ng); }), GEO = {};
  const item = async (kind, id) => {
    if (IT[kind] && IT[kind].id === id) return IT[kind]; const L = X.lite ? '_lite' : '', l = await lookLoad(url('wear/' + kind + '-' + id + L + '.bin')); if (!l || !l.glb && !l.geo) return id === 'std' ? null : item(kind, 'std');      // まだ無い ID のときは、標準の物を着せる
    if (l.geo) { const f = 'wear/' + l.geo + L + '.glb'; try { l.glb = await (GEO[f] || (GEO[f] = buf(url(f)))); } catch (e) { delete GEO[f]; return null; } }
    l.id = id; l.kind = kind; const g = new T.GLTFLoader(); g.setMeshoptDecoder(root.MeshoptDecoder); l.scene = await new Promise((ok, ng) => g.parse(l.glb, '', r => ok(r.scene), ng)); l.glb = null; return l; };
  /* 品物の色の表（pal）から、頂点ごとの地の色・つや・金属を作る。頂点の色の赤＝陰り、緑＝塗り分けの番号。
     over＝筒つきのグローブと合わせるとき：筒の中に入る袖の先（手首から 7.2cm まで）は描かず、筒の口のすぐ外に影を付ける */
  function tint(o, l, over, rig, done) {
    let h = done.get(o.geometry); if (h) { o.geometry = h; return; } const g = o.geometry, C = g.attributes.color, P = g.attributes.position, n = C.count, key = o.material.name.slice(4), T0 = l.pal[key] || null, A = new Float32Array(n * 3), M = new Float32Array(n * 3), k = P.normalized ? 1 / (P.array instanceof Int16Array ? 32767 : 127) : 1, W = new T.Vector3(...rig.W), ax = new T.Vector3(...rig.E).sub(W).normalize(), p = new T.Vector3(), D = new Float32Array(n), ss = x => (x = clamp(x, 0, 1)) * x * (3 - 2 * x);
    for (let i = 0; i < n; i++) { let v = C.getY(i); if (v <= 1) v *= 255; const c = T0 ? T0[Math.min(T0.length - 1, Math.round(v / (key === 'trim' ? 28 : 85)))] : [1, 1, 1, .3, .1]; A.set(c.slice(0, 3), i * 3); M[i * 3] = c[3]; M[i * 3 + 1] = c[4]; D[i] = p.set(P.getX(i) * k, P.getY(i) * k, P.getZ(i) * k).applyMatrix4(o.bindMatrix).sub(W).dot(ax); M[i * 3 + 2] = over ? .28 + .72 * ss((D[i] - .089) / .030) : 1; }
    h = new T.BufferGeometry(); for (const c in g.attributes) h.setAttribute(c, g.attributes[c]); h.setAttribute('aCol', new T.BufferAttribute(A, 3)); h.setAttribute('aMt', new T.BufferAttribute(M, 3));
    if (over) { const I = g.index.array, J = []; for (let i = 0; i < I.length; i += 3) if (D[I[i]] > .072 || D[I[i + 1]] > .072 || D[I[i + 2]] > .072) J.push(I[i], I[i + 1], I[i + 2]); h.setIndex(n > 65535 ? new T.BufferAttribute(new Uint32Array(J), 1) : new T.BufferAttribute(new Uint16Array(J), 1)); } else h.setIndex(g.index);
    done.set(g, h); o.geometry = h;
  }
  const strip = l => { l.rt.forEach(t => t.dispose()); if (l.slv) l.slv.dispose(); for (const k in l.tx || {}) l.tx[k].dispose(); l.scene.traverse(o => { if (!o.isMesh) return; o.geometry.dispose(); const m = o.material; for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); }); };
  function dress(list) {
    if (X.arms) { X.arms.object.traverse(o => { if (o.isSkinnedMesh) { o.geometry.dispose(); o.material.dispose(); } }); X.arms.dispose(); } for (const l of list) { if (IT[l.kind] && IT[l.kind] !== l) strip(IT[l.kind]); IT[l.kind] = l; l.use = []; X.worn[l.kind] = l.id; } SK.w = 0;
    const over = !/-t$/.test(list[0].geo || ''), done = new Map();
    X.arms = root.LSXArms.create(T, list.map(l => l.scene), X.bike, { env: X.fill }); X.arms.object.traverse(o => { if (!o.isSkinnedMesh) return; const l = list[o.userData.part]; o.material = o.material.clone(); if (l.pal) tint(o, l, over && l.kind === 'suit', X.arms.rig, done); hook(o.material, 'cloth', cloth, X.lookOn ? lookOf(l, o.parent.scale.x < 0 ? 'R' : 'L', o, true) : null, !!l.pal); }); if (X.lookOn) list.forEach(l => lookRest(l, null));
    const c = IT.suit; if (c.img && c.img.sleeve) { c.slv = new T.Texture(c.img.sleeve); c.slv.flipY = false; c.slv.generateMipmaps = false; c.slv.minFilter = T.LinearFilter; c.slv.needsUpdate = true; } if (mirU) mirU.s.value = c.slv || null;
  }
  /* 着ているグローブとウェアを切り替える：LSX60.wear({ glove: 'ID', suit: 'ID' })（片方だけでもよい）。読み終わるまでは今のまま。続けて呼んだときは、最後の指定になる。ファイルが無い ID は標準（std）の物になる */
  let wN = 0; X.wear = async ids => { Object.assign(X.want, ids); if (!X.ready || !X.arms) return false; const n = ++wN, w = Object.assign({}, X.want), a = await Promise.all([item('glove', w.glove), item('suit', w.suit)]); if (n !== wN || !a[0] || !a[1] || !X.bike) return false; if (IT.glove !== a[0] || IT.suit !== a[1]) dress(a); return true; };

  const js = u => new Promise((ok, ng) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = () => ng(new Error(u)); document.head.appendChild(s); });
  let line = Promise.resolve(); X.load = (base, opt) => line = line.catch(() => {}).then(() => load(base, opt || {}));      // 続けて呼ばれても、1 台ずつ順に読む
  const load = async (base, opt) => {
    const id = opt.bike || X.cur || 'yzf-r1-2026', bk = BIKES[id]; conf = { base, opt: Object.assign({}, opt, { bike: null }), fail: conf && conf.fail }; if (!bk || X.ready && X.cur === id) return X; if (X.ready) drop(); T = root.THREE; if (!T.GLTFLoader) await js((opt.lib || CDN) + 'loaders/GLTFLoader.js'); if (!root.MeshoptDecoder) await js((opt.lib || CDN) + 'libs/meshopt_decoder.js');
    // 景色の仕上げ（pF）と同じ明るさの曲線を、バイクにも使う。CustomToneMapping はゲーム側では使っていないので、ほかの絵は変わらない
    const ch = T.ShaderChunk, k = 'tonemapping_pars_fragment'; if (ch[k].indexOf('2.51') < 0) ch[k] = ch[k].replace(/vec3 CustomToneMapping\([^}]*\}/, 'vec3 CustomToneMapping( vec3 color ) { color *= toneMappingExposure; return pow( clamp( ( color * ( 2.51 * color + 0.03 ) ) / ( color * ( 2.43 * color + 0.59 ) + 0.14 ), 0., 1. ), vec3( 1. / 2.2 ) ); }');
    url = f => (opt.src && opt.src[f]) || base + f; const get = f => new Promise((ok, ng) => { const l = new T.GLTFLoader(); l.setMeshoptDecoder(root.MeshoptDecoder); l.load(url(f), g => ok(g.scene), undefined, ng); }), L = opt.lite ? '_lite' : '';
    if (opt.arms !== false && !root.LSXArms) await js(url('lsxr1-arms.js'));
    X.lite = !!opt.lite; Object.assign(X.want, opt.wear); const w0 = opt.arms === false ? null : Object.assign({}, X.want), [m, far, lk, g0, s0] = await Promise.all([get(bk.ride + L + '.glb'), get(bk.far + '.glb'), opt.look === false ? null : lookLoad(url(bk.look + L + '.bin')), w0 && item('glove', w0.glove), w0 && item('suit', w0.suit)]); LK = lk; X.cur = id; BK = bk; lkC = CAN(bk); lkW = CAN(BIKES['yzf-r1-2026']); X.lookOn = opt.look !== false;
    const S = X.scene = new T.Scene(); spin = new T.Group(); tilt = new T.Group(); spin.add(tilt); S.add(spin);
    // 映り込みの強さ。塗装の空の映り込みは、白っぽくならないよう弱める（景色の映り込みが使えるときは、そちらに替わる）
    TK = { uTk: { value: null }, uTkOn: { value: 0 }, uExpo: exp, uSpD: { value: .4 }, uAmb: { value: X.amb }, uRim: { value: new T.Color(0, 0, 0) }, uRc: { value: new T.Vector3(...(bk.rimc || [1, 1, 1])) }, uBk: { value: new T.Matrix3() }, uEb: { value: new T.Vector3() }, uLon: { value: 0 }, uLk: { value: new T.Vector3(1, 1, 1) }, uFl: X.fl = X.fl || { value: new T.Vector2(1, 2.6) }, uGl: { value: new T.Vector3(0, 1, 0) }, uV2C: { value: new T.Matrix3() }, uC2V: { value: new T.Matrix3() }, uB0: { value: new T.Vector3(...bk.box[0]) }, uB1: { value: new T.Vector3(...bk.box[1]) }, uCap: { value: bk.cap }, uCo: { value: new T.Vector2(...(bk.coat || [.09, .11])) }, uSf: { value: bk.soft || 0 }, uSv: { value: new T.Vector4(...(bk.silver || [0, 0, 0, 0]).slice(0, 4)) }, uSs: { value: new T.Vector4(...(bk.silver || [0, 0, 1, 1]).slice(-4)) }, ...Object.fromEntries(['uGc', 'uGu', 'uGw', 'uGs'].map((k, i) => [k, { value: bk.lamp.map(l => new T.Vector3(...l[i])) }])) };
    const inSteer = o => { for (; o; o = o.parent) if (o.name === 'steering') return true; return false; };
    m.traverse(o => {
      if (!o.isMesh) return; let M = o.material; const n = M.name; o.receiveShadow = !M.transparent; let k = null; if (LK && (/^paint/.test(n) || n === 'palette' || /^g_/.test(n))) { M = o.material = M.clone(); k = lookOf(LK, inSteer(o) ? 'steer' : 'body', o); } M.envMapIntensity = X.fill * (n === 'paint_in' ? X.pin : /^paint/.test(n) ? .30 : n === 'dash_screen' ? .22 : 1);
      if (/^paint/.test(n)) hook(M, 'paint', bk.silver && k && n === 'paint_silver' ? silver : paint, k); else if (/^cp_/.test(n)) hook(M, 'cp', parts, null); else if (n === 'palette' || /^g_/.test(n)) hook(M, /^g_plastic/.test(n) ? 'panel' : 'parts', parts, k); else if (n === 'rim') { hook(M, 'rim', rim); M.color.setScalar(.42); M.envMapIntensity = X.fill * .5; }
      else if (n === 'glass_screen') { hook(M, 'glass', glass); M.premultipliedAlpha = true; M.depthWrite = false; M.envMapIntensity = X.fill * .7; M.color.setRGB(0, 0, 0); }
    });
    X.bike = root.LSXR1.create(T, m); tilt.add(m); X.bike.shadow(far); if (X.fast.cut) far.traverse(o => { if (!o.isMesh) return; o.onBeforeRender = (r, s, c, g) => g.setDrawRange(0, 0); o.onAfterRender = (r, s, c, g) => g.setDrawRange(0, Infinity); }); if (LK) lookRest(LK, m); if (g0 && s0) dress([g0, s0]);
    sun = new T.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.setScalar(opt.lite ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 1, far: 11 }); sun.shadow.bias = -.0003; sun.shadow.normalBias = .004; S.add(sun, sun.target);
    cam = X.camera = new T.PerspectiveCamera(); X.samples = X.fast.smp !== undefined ? X.fast.smp : opt.lite ? 2 : 4;
    quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { t: { value: null }, h: { value: 1 } }, vertexShader: 'varying vec2 v;uniform float h;void main(){v=uv;gl_Position=vec4(position.x,(position.y+1.)*h-1.,0.,1.);}', fragmentShader: 'varying vec2 v;uniform sampler2D t;void main(){gl_FragColor=texture2D(t,v);}', transparent: true, depthTest: false, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor })); quad.frustumCulled = false;
    flat = new T.Scene(); flat.add(quad); oc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); X.ready = true; if (w0) X.wear({}); return X;      // 読み込みの途中で着替えていたら、ここで着せ直す
  };

  /* 映り込み：ゲームの空（雲も含む）をそのまま写し取る。太陽の高さか雲の量が変わったときだけ作り直す */
  let envRT = null;
  function envMap(q, dir) {
    const sky = q.scn.children.find(m => m.isMesh && m.material.uniforms && m.material.uniforms.cTop && m.material.uniforms.sunD), key = Math.round(q.E.sunEl / 3) + '|' + (sky ? Math.round(sky.material.uniforms.cloud.value * 6) : 0); if (key === envKey || q.tt - envAt < 20 && envKey) return; envKey = key; envAt = q.tt;
    const sc = new T.Scene(), lin = a => new T.Color(a[0] / 255, a[1] / 255, a[2] / 255).convertSRGBToLinear(), up = Math.max(0, dir.y), g = lin(q.E.cHor).multiplyScalar(.12).add(q.sun.color.clone().multiplyScalar(.12 * q.sun.intensity * up)); let back = null;
    if (sky) { const u = sky.material.uniforms, s0 = u.sunD.value.clone(), h0 = u.hd.value, e0 = u.env.value; u.sunD.value.copy(dir); u.hd.value = 0; u.env.value = 1; if (!skyM || skyM.src !== sky.material) { const M = sky.material, f = M.fragmentShader; skyM = new T.ShaderMaterial({ uniforms: M.uniforms, vertexShader: M.vertexShader, fragmentShader: f.slice(0, f.lastIndexOf('}')) + ' gl_FragColor = linearToOutputTexel( vec4( clamp( gl_FragColor.rgb, 0., 60. ), 1. ) ); }', side: M.side, depthWrite: false, depthTest: M.depthTest, defines: Object.assign({}, M.defines) }); skyM.src = M; }      // 環境マップは RGBE で持つので、空の絵も同じ形に直して描く（直さないと真っ黒になる）
      const m = new T.Mesh(sky.geometry, skyM); m.frustumCulled = false; m.renderOrder = -10; sc.add(m); back = () => { u.sunD.value.copy(s0); u.hd.value = h0; u.env.value = e0; }; }
    else sc.background = lin(q.E.cMid);
    const d = new T.Mesh(new T.CircleGeometry(150, 48), new T.MeshBasicMaterial({ color: g, toneMapped: false })); d.rotation.x = -Math.PI / 2; d.position.y = -1; sc.add(d);
    const pm = new T.PMREMGenerator(q.R), t = pm.fromScene(sc, 0, .1, 400); pm.dispose(); d.geometry.dispose(); d.material.dispose(); if (back) back(); if (envRT) envRT.dispose(); envRT = t; X.scene.environment = t.texture;
  }
  /* ミラー：ゲームがすでに描いている後ろの景色（RTm。縦 18 度、横縦比 2.9）から、左右それぞれの向きの所を映す */
  function mirrors(tex) {
    if (mirU) { mirU.t.value = tex; mirU.w.value = X.arms && X.arms.object.visible && mirU.s.value ? 1 : 0; return; } mirU = { t: { value: tex }, s: { value: IT.suit && IT.suit.slv || null }, w: { value: 0 } };
    for (const s of 'LR') { const o = X.bike.nodes['mirror_' + s]; if (!o) continue; const U = o.geometry.attributes.uv, m = [9, 9, -9, -9]; for (let i = 0; i < U.count; i++) { m[0] = Math.min(m[0], U.getX(i)); m[1] = Math.min(m[1], U.getY(i)); m[2] = Math.max(m[2], U.getX(i)); m[3] = Math.max(m[3], U.getY(i)); }
      o.material = new T.ShaderMaterial({ uniforms: { b: { value: new T.Vector4(m[0], m[1], 1 / (m[2] - m[0]), 1 / (m[3] - m[1])) }, t: mirU.t, s: mirU.s, w: mirU.w, e: exp, l: TK.uLk, c: { value: new T.Vector2(.5 + (s === 'L' ? 1 : -1) * BK.mir[0], BK.mir[1]) }, k: { value: new T.Vector2(BK.mir[2], BK.mir[3]) }, h: { value: s === 'L' ? 0 : .5 }, q3: { value: new T.Vector3(...(BK.slv || [1.12, 1, .88])) }, z: { value: new T.Vector2(BK.slvz || 1, s === 'L' ? 1 : 0) } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'varying vec2 v;uniform sampler2D t,s;uniform float e,h,w;uniform vec2 c,k;uniform vec3 l,q3;uniform vec4 b;uniform vec2 z;void main(){vec2 q=(v-b.xy)*b.zw;vec3 M=texture2D(t,c+(q-.5)*k).rgb*e;vec2 g=vec2(z.y,1.)+(vec2(1.-q.x,1.-q.y)-vec2(z.y,1.))/z.x;vec4 S=texture2D(s,vec2(h+clamp(g.x,.004,.996)*.5,g.y));S.a*=step(0.,g.y)*step(0.,g.x)*step(g.x,1.);M=mix(M,S.rgb*S.rgb*dot(l,vec3(.333))*e*1.15*q3,S.a*w);M=(M*(2.51*M+.03))/(M*(2.43*M+.59)+.14);gl_FragColor=vec4(pow(clamp(M,0.,1.),vec3(1./2.2))*vec3(.84,.87,.91)+.008,1.);}', side: T.DoubleSide, toneMapped: false }); }      // s＝乗り手の袖
  }

  /* メーター：ゲームの今の表示（dashR1）を、そのまま 3D の画面に描いてもらう。描画先（2D の ctx）を返すので、ゲームの ctx をこれに替えて dashR1(0, 0, LSX60.dashW) を呼ぶ。
     中身を描くのはゲーム側なので、デザインも、数字の更新のしかたも、今のコックピットのまま。一度も呼ばれないときは、モデルに入っている停車中の画面（同じデザインの絵）が出る */
  X.dash = () => {
    if (!X.ready || !X.bike) return null;
    if (!DS) { const o = X.bike.nodes.dash_screen, m = o && (o.isMesh ? o : o.children.find(c => c.isMesh)); if (!m) return null; const c = document.createElement('canvas'); c.width = X.dashW = X.lite ? 512 : 800; c.height = Math.round(c.width * BK.dash[0]); const t = new T.CanvasTexture(c); t.flipY = false; t.anisotropy = 8; X.bike.dashOff();
      // 明るさの曲線を通さず、描いた色のまま出す。うすい斜めの反射だけ重ねる（写真の画面に重ねているものと同じ）
      const nd = BK.face && BK.face.nd, V4 = a => ({ value: new T.Vector4(...a) }), un = { t: { value: t }, e: exp, l: TK.uLk }; if (nd) Object.assign(un, { nF: V4(nd.f), nA: V4([1e6, 0, 0, 0]), nB: V4([1e6, 0, 0, 0]), nP: V4(nd.p), nQ: V4(nd.q), nS: V4(nd.s), nC: { value: new T.Vector3(...nd.c) }, nM: { value: nd.m || 0 } });
      m.material = new T.ShaderMaterial({ uniforms: un, defines: nd ? { NDL: 1 } : {}, extensions: { derivatives: true }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v;uniform sampler2D t;uniform float e;uniform vec3 l;\n#ifdef NDL\nuniform vec4 nF,nA,nB,nP,nQ,nS;uniform vec3 nC;uniform float nM;float nK(vec2 p,vec2 u,float w){float d=dot(p,u),o=abs(p.y*u.x-p.x*u.y),h=d<nQ.x?mix(nP.y,nP.z,clamp((d-nP.x)/max(nQ.x-nP.x,.001),0.,1.)):d<nQ.y?mix(nP.z,nP.w,(d-nQ.x)/(nQ.y-nQ.x)):nP.w*(nQ.z-d)/(nQ.z-nQ.y);return clamp((h-o)/w+.5,0.,1.)*clamp((d-nP.x)/w+.5,0.,1.)*clamp((nQ.z-d)/w+.5,0.,1.);}vec3 nD(vec3 c,vec2 p,vec4 n,float w){p-=n.xy;if(dot(p,p)>nS.w)return c;float g=n.z-n.w,m=abs(g)>.015?6.:1.,s=0.,k=0.;vec3 q=vec3(0.);for(int i=0;i<6;i++){if(float(i)>=m)break;float a=n.z-g*.5*float(i)/max(m-1.,1.);vec2 u=vec2(cos(a),sin(a));float z=nK(p,u,w),o=p.y*u.x-p.x*u.y;s+=nK(p-nS.xy,u,w*1.5);k+=z;q+=z*(nM>.5?mix(nC,vec3(1.,.745,.667),.55*clamp((.5-abs(o))/w+.5,0.,1.)):nC*(1.-.16*clamp(o/w+.5,0.,1.)));}c*=1.-nS.z*s/m;return c*(1.-k/m)+q/m;}\n#endif\nvoid main(){vec3 c=texture2D(t,v).rgb;\n#ifdef NDL\nvec2 P=nF.xy+v*nF.zw;float w=(length(dFdx(P))+length(dFdy(P)))*.5;c=nD(nD(c,P,nA,w),P,nB,w);\n#endif\nfloat q=(v.x*.7+v.y*.58)/1.05,a=min(1.,2.*e*dot(l,vec3(.333)));c+=vec3(.745,.823,.96)*mix(smoothstep(.15,.42,q)*(.012+.07*a),(1.-smoothstep(.5,.8,q))*(.006+.02*a),smoothstep(.42,.5,q));gl_FragColor=vec4(c,1.);}', toneMapped: false }); DS = { g: c.getContext('2d'), c, t, on: 0, u: un, ky: null, kt: 0 }; }
    const g = DS.g, w = DS.c.width, h = DS.c.height, m = w * BK.dash[1]; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#060607'; g.fillRect(0, 0, w, h); DS.y = (h - m) / 2; if (!BK.face) g.setTransform(1, 0, 0, m / (w * 206 / 400), 0, DS.y); DS.on = 1; return g;
  };
  /* 車体が映る、いちばん上の高さ（画素。下から）。0.06 きざみで、足りなくなったらすぐ広げ、余ったら 2 秒たってから縮める */
  const TOP = { p: null }; function reach(c, W, H, tt) {
    if (!TOP.p || TOP.b !== X.bike) { TOP.b = X.bike; TOP.p = []; X.bike.object.traverse(o => { if (!o.isMesh || !/^(glass_screen|rim|mirror)/.test(o.material.name + '') && !/^(glass_screen|mirror|cowl)/.test(o.name)) return; if (o.material.colorWrite === false) return; const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox.clone().expandByScalar(BK.top || 0); for (let i = 0; i < 8; i++) TOP.p.push([o, new T.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z)]); }); }
    const m = new T.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), v = new T.Vector4(); let y = -1; for (const [o, p] of TOP.p) { v.set(p.x, p.y, p.z, 1).applyMatrix4(o.matrixWorld).applyMatrix4(m); if (v.w > .02) y = Math.max(y, v.y / v.w); }
    const k = clamp(Math.ceil(((y + 1) / 2 + .012) / .06) * .06, .3, 1); if (k > RH || tt - RT0 > 2) { RH = k; RT0 = tt; } else if (k > RH - .06) RT0 = tt; return Math.min(H, Math.max(2, Math.round(H * RH)));
  }
  /* 手・腕・レバーが、前に影を描いたときから（車体から見て）2mm より動いたか */
  const mv = []; function moved(iv, s) { if (!X.arms) return false; if (s.ar !== X.arms) { s.ar = X.arms; s.bn = []; X.arms.object.traverse(o => { if (o.isBone) s.bn.push(o); }); for (const k of ['lever_brake', 'lever_clutch']) if (X.bike.nodes[k]) s.bn.push(X.bike.nodes[k]); s.bp = s.bn.map(() => [0, 0, 0]); s.pw = 1; } let m = 0; const e = iv.elements; for (let i = 0; i < s.bn.length; i++) { const w = s.bn[i].matrixWorld.elements, x = w[12] + w[0] * .04, y = w[13] + w[1] * .04, z = w[14] + w[2] * .04, a = e[0] * x + e[4] * y + e[8] * z + e[12], b = e[1] * x + e[5] * y + e[9] * z + e[13], c = e[2] * x + e[6] * y + e[10] * z + e[14], q = s.bp[i]; m = Math.max(m, Math.abs(a - q[0]) + Math.abs(b - q[1]) + Math.abs(c - q[2])); mv[i * 3] = a; mv[i * 3 + 1] = b; mv[i * 3 + 2] = c; } if (m > .003 || s.pw) { s.pw = 0; for (let i = 0; i < s.bn.length; i++) s.bp[i] = [mv[i * 3], mv[i * 3 + 1], mv[i * 3 + 2]]; return true; } return false; }
  /* 材質と質感の用意（走り出す前に、1 つずつ）：焼き付けの絵を詰める → 影の地図 → 材質ごとに、小さな絵へ 1 回ずつ描く */
  X.warm = function* (R) {
    const M = R.shadowMap, sv = f => { const k = [R.toneMapping, R.toneMappingExposure, R.autoClear, M.autoUpdate, M.enabled, M.needsUpdate, R.getClearAlpha(), R.getRenderTarget()], c = new T.Color(); R.getClearColor(c); try { R.autoClear = false; M.enabled = true; M.autoUpdate = false; M.needsUpdate = false; R.setClearColor(0, 0); R.toneMapping = T.CustomToneMapping; R.toneMappingExposure = 1; f(); } finally { R.toneMapping = k[0]; R.toneMappingExposure = k[1]; R.autoClear = k[2]; M.autoUpdate = k[3]; M.enabled = k[4]; M.needsUpdate = k[5]; R.setClearColor(c, k[6]); R.setRenderTarget(k[7]); } };
    for (let l; X.lookOn && (l = [LK, IT.glove, IT.suit].find(l => l && l.step < 3));) { sv(() => lookPack(R, l)); yield 1; }
    let env = null; if (!X.scene.environment) { sv(() => { const pm = new T.PMREMGenerator(R), s = new T.Scene(); s.background = new T.Color(.5, .5, .5); env = pm.fromScene(s, 0, .1, 100).texture; pm.dispose(); }); yield 1; }
    const t = X.samples ? new T.WebGLMultisampleRenderTarget(8, 8, { format: T.RGBAFormat }) : new T.WebGLRenderTarget(8, 8, { format: T.RGBAFormat }), c = new T.PerspectiveCamera(60, 1, .03, 20), G = new Map(); c.position.set(0, 1.5, 0); c.updateMatrixWorld(); for (const l of [LK, IT.glove, IT.suit]) if (l && l.u) l.u.uLon.value = l.step === 3 ? 1 : 0;
    X.scene.traverse(o => { if (!o.isMesh || o.material.colorWrite === false) return; const k = o.material.uuid; if (!G.has(k)) G.set(k, []); G.get(k).push(o); }); let first = 1;
    for (const L of G.values()) { const H = []; if (!X.scene) break; sv(() => { X.scene.traverse(o => { if (o.isMesh && (first && o.castShadow && o.material.colorWrite === false ? false : !L.includes(o)) && o.visible) { o.visible = false; H.push(o); } }); const cu = L.map(o => o.frustumCulled); L.forEach(o => { o.frustumCulled = false; }); const e0 = X.scene.environment; if (!e0) X.scene.environment = env; M.needsUpdate = !!first; R.setRenderTarget(t); R.clear(); R.render(X.scene, c); X.scene.environment = e0; L.forEach((o, i) => { o.frustumCulled = cu[i]; }); for (const o of H) o.visible = true; }); first = 0; SK.w = 0; yield 1; }
    t.dispose(); if (env) env.dispose();
  };
  X.redo = () => { if (rt) rt.dispose(); rt = null; }; X.sun = () => sun; X.rt = () => rt;
  X.draw = q => {
    const { R, HP, W, H, E } = q, b = X.bike; if (!HP.geo || !HP.on) return; const el = E.sunEl * D, az = E.sunAz * D, dir = new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)), dt = q.o.dt || .016;
    // 向き（車体は、目線の先行ぶんを引いた進行方向）と傾き。方角はゲームと同じ（北が −Z、東が ＋X）
    spin.rotation.y = Math.PI - (q.wh - q.look); tilt.rotation.z = -HP.ph;
    const c = new T.Vector3(0, .85, .7).applyAxisAngle(new T.Vector3(0, 1, 0), spin.rotation.y); sun.target.position.copy(c); sun.position.copy(c).addScaledVector(dir, 6); sun.color.copy(q.sun.color); sun.intensity = q.sun.intensity;
    b.set(root.LSXR1.fromSim(q.S, q.bike)); b.set({ steer: HP.st, dive: clamp(-HP.g * .0052, -.018, .052), squat: clamp(HP.g * .0022, -.012, .03) }); b.glow = 1.15 / q.exp; b.update(dt);
    const lks = [LK, IT.glove, IT.suit].filter(l => l && X.lookOn); for (const l of lks) l.u.uLon.value = l.step === 3 && X.look > 0 ? 1 : 0;
    { const a = q.E.cHor, b = q.E.cMid, k = X.rim, on = LK && LK.u.uLon.value; TK.uAmb.value = X.amb * (on ? .50 : 1); TK.uSpD.value = on ? .22 : .4;      // 焼き付けが無い所（頭を動かすと見えてくる裏側など）も、焼き付けた所と同じくらいの暗さにそろえる
      const l = Math.pow((a[0] + b[0] + a[1] + b[1] + a[2] + b[2]) / 1530, 2.2) * k / q.exp; TK.uRim.value.setRGB(l * .96, l * .95, l * 1.06); { let m = l / k * (X.look || 1); const t = [a[0] + b[0], a[1] + b[1], a[2] + b[2]], g = (t[0] + t[1] + t[2]) / 3 || 1, n = (BK.nite || 0) * clamp(1.25 - g / 200, 0, 1); m *= 1 + n;      // 夜：写真のコックピットと同じくらい、うっすら見えるようにする
        TK.uLk.value.set(m * (.75 + .25 * t[0] / g) * (1 - .06 * n), m * (.75 + .25 * t[1] / g), m * (.75 + .25 * t[2] / g) * (1 + .22 * n)); const r = HP.ph * .6; TK.uGl.value.set(Math.sin(r), Math.cos(r), X.gloss); } }      // 縁の明るさは空の明るさに合わせる
    if (X.silver) { TK.uSv.value.set(...X.silver.slice(0, 4)); TK.uSs.value.set(...X.silver.slice(4)); }
    exp.value = q.exp; if (q.RTm) mirrors(q.RTm.texture); X.scene.updateMatrixWorld();
    if (DS && DS.on) { const g = DS.g, c = DS.c, w = c.width, h = c.height, y = Math.ceil(DS.y); DS.on = 0; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.drawImage(c, 0, y + 1, w, 1, 0, 0, w, y + 1); g.drawImage(c, 0, h - y - 3, w, 1, 0, h - y - 2, w, y + 2); DS.t.needsUpdate = true; }      // 表示の上下の余りは、いちばん端の色で埋める
    // 振動と段差の揺れは、写真を描くとき（drawBike）と同じ量
    const s = Math.sin, t = q.tt; b.view(cam, HP, { W, H, f: q.f, f0: q.WB * .95, dx: (s(t * 17) + s(t * 29.3)) * q.vibA * .5, dy: (s(t * 21.7) + s(t * 12.1)) * q.vibA * .5 - q.bY * (q.fv ? .5 : .35) }); if (X.arms) { X.arms.update(dt, cam); FI.L.value = X.arms.hold.L; FI.R.value = X.arms.hold.R; }
    let hc = H; if (X.fast.reg) { hc = reach(cam, W, H, q.tt); const e = cam.projectionMatrix.elements, s = H / hc; for (let i = 0; i < 4; i++) e[i * 4 + 1] = s * e[i * 4 + 1] + (s - 1) * e[i * 4 + 3]; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); } quad.material.uniforms.h.value = hc / H; X.stat.h = hc / H;
    const rw = Math.round(W * (X.fast.res || 1)), rh = Math.round(hc * (X.fast.res || 1)); if (!rt || rt.width !== rw || rt.height !== rh) { if (rt) rt.dispose(); rt = X.samples ? new T.WebGLMultisampleRenderTarget(rw, rh, { format: T.RGBAFormat }) : new T.WebGLRenderTarget(rw, rh, { format: T.RGBAFormat }); rt.samples = X.samples; rt.texture.generateMipmaps = false; quad.material.uniforms.t.value = rt.texture; }
    // 流れる景色の絵。向きの表は、画質が変わるとゲーム側で作り直されるので、そのつど入れ直す
    { const t = tq && tq.t; let on = 0; if (t && !t.ls) dirs(t); else if (t && q.tk) on = 1; TK.uTk.value = on ? q.tk : null; TK.uTkOn.value = on; b.object.updateMatrixWorld(); const A = new T.Matrix4().copy(b.object.matrixWorld).invert().multiply(cam.matrixWorld), e = A.elements; TK.uBk.value.set(-e[0], -e[4], -e[8], e[1], e[5], e[9], e[2], e[6], e[10]); TK.uEb.value.set(-e[12], e[13], e[14]); TK.uV2C.value.setFromMatrix4(new T.Matrix4().multiplyMatrices(lkC, A)); TK.uC2V.value.copy(TK.uV2C.value).transpose();
      if (X.arms) for (const l of [IT.glove, IT.suit]) if (l) for (const { u, skin, g } of l.use) if (skin) { u.uV2C.value.setFromMatrix4(new T.Matrix4().copy(X.arms.map[g]).invert().premultiply(lkW).multiply(A)); u.uC2V.value.copy(u.uV2C.value).transpose(); } }
    const M = R.shadowMap, k = [R.toneMapping, R.toneMappingExposure, R.autoClear, M.autoUpdate, M.enabled, R.getClearAlpha()], c0 = new T.Color(); R.getClearColor(c0);
    R.autoClear = false; M.enabled = true; const nu = M.needsUpdate; { const bw = tilt.matrixWorld, iv = new T.Matrix4().copy(bw).invert(), db = dir.clone().transformDirection(iv), s = SK, up = !X.fast.keep || !s.m || s.n > 40 || s.w < 6 || db.dot(s.d) < .99985 || Math.abs(HP.st - s.st) > .010 || moved(iv, s); M.autoUpdate = false; M.needsUpdate = up; if (up) { X.stat.sh++; s.up = 1; s.d = db; s.st = HP.st; s.n = 0; s.w++; } else { s.up = 0; s.n++; sun.shadow.matrix.multiplyMatrices(s.m, s.b).multiply(iv); } } X.stat.n++; R.setClearColor(0, 0); envMap(q, dir); R.toneMapping = T.CustomToneMapping; R.toneMappingExposure = q.exp;
    { const l = lks.find(l => l.step < 3); if (l) lookPack(R, l); } R.setRenderTarget(rt); R.clear(); R.render(X.scene, cam); R.toneMapping = k[0]; R.toneMappingExposure = k[1]; R.setRenderTarget(null); R.render(flat, oc);
    if (SK.up) { SK.m = sun.shadow.matrix.clone(); SK.b = tilt.matrixWorld.clone(); } M.needsUpdate = nu; R.autoClear = k[2]; M.autoUpdate = k[3]; M.enabled = k[4]; R.setClearColor(c0, k[5]);
  };
  /* 使っていたメモリをすべて返す（別の車種に切り替えて、しばらく使わないとき。また使うときは load から） */
  const drop = () => {
    X.ready = false; const seen = new Set(), free = o => { if (o && o.dispose && !seen.has(o)) { seen.add(o); o.dispose(); } };
    if (X.scene) { X.scene.traverse(o => { free(o.geometry); if (o.skeleton) free(o.skeleton); for (const m of [].concat(o.material || [])) { for (const k in m) if (m[k] && m[k].isTexture) free(m[k]); free(m); } }); } free(envRT); envRT = null; if (tq) { free(tq.t); free(tq.kt); }
    if (sun && sun.shadow.map) free(sun.shadow.map); for (const l of [LK, IT.glove, IT.suit]) if (l) { l.rt.forEach(free); for (const k in l.tx || {}) free(l.tx[k]); free(l.slv); if (l.scene) strip(l); } free(rt); rt = null; if (quad) { free(quad.geometry); free(quad.material); } X.scene = X.bike = X.arms = LK = null; IT = {}; envKey = ''; mirU = null; tq = null; TOP.p = null; RH = 0; SK = { m: null, b: null, d: null, st: 0, n: 0, w: 0, up: 0 }; if (DS) free(DS.t); DS = null; if (TK) TK.uTk.value = null;
  };
  X.dispose = () => { drop(); X.cur = conf = nextId = null; };      // conf を消すので、use を呼んでも勝手には読み直さない
  root.LSX60 = X;
})(typeof window !== 'undefined' ? window : globalThis);
;
/* H2R：車種ごとのファイル。lsxr1.js・lsxr1-arms.js・lsxr1-ls60.js のあとに置く（同じ束の最後に足すだけでよい） */
(function () {
  'use strict'; if (!window.LSX60 || !window.LSX60.add) return;
/* H2R のメーター：回転計の文字盤（橙の数字・白い目盛り・赤い針）と、青い液晶。座標は今のコックピット写真の画素（1280 幅）。
   g＝描く先、w＝絵の幅、s＝{ rpm 回転数, kmh 速度, gear 0=N, trip '12.3', bst 過給 0..1, ign キー, abs ABS 作動中, oil 油圧の警告 } */
const faceH2R = (() => {
  const F = '"Barlow Condensed","Arial Narrow","Roboto Condensed",sans-serif', U0 = 505.1, V0 = 161.1, UW = 300.77, CX = 612.5, CY = 272.5, R = Math.PI / 180;
  const ang = k => (k < 4 ? 64.8 + k * 13.55 : 119 + (k - 4) * 14.55) * R; let base = null;
  /* 7 セグメントの数字。x＝左、y＝上、h＝高さ、t＝線の太さ */
  const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '' };
  const digit = (g, x, y, h, c, t, ink, ghost) => {
    const w = h * .56, m = h / 2, q = t * .5, k = t * .16, sl = .05 * h, P = (px, py) => [x + px + sl * (1 - py / h), y + py], H = (yy) => [[q + k, yy], [q + k + q, yy - q], [w - q - k - q, yy - q], [w - q - k, yy], [w - q - k - q, yy + q], [q + k + q, yy + q]], V = (xx, a, b) => [[xx, a + k], [xx + q, a + k + q], [xx + q, b - k - q], [xx, b - k], [xx - q, b - k - q], [xx - q, a + k + q]];
    const S = { a: H(q), g: H(m), d: H(h - q), f: V(q, q, m), b: V(w - q, q, m), e: V(q, m, h - q), c: V(w - q, m, h - q) }, on = SEG[c] || ''; for (const n in S) { g.fillStyle = on.indexOf(n) >= 0 ? ink : ghost; if (on.indexOf(n) < 0 && !ghost) continue; g.beginPath(); S[n].forEach((p, i) => { const a = P(p[0], p[1]); i ? g.lineTo(a[0], a[1]) : g.moveTo(a[0], a[1]); }); g.closePath(); g.fill(); } return w;
  };
  const number = (g, xr, y, h, s, n, t, ink, ghost) => { const st = h * .74; s = String(s).padStart(n, ' '); let x = xr - st * s.length + h * .18; for (const c of s) { digit(g, x, y, h, c, t, ink, ghost); x += st; } };
  /* 動かない所：文字盤。1 度だけ描いて使い回す */
  function dial(w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), k = w / UW; g.scale(k, k); g.translate(-U0, -V0); g.fillStyle = '#060607'; g.fillRect(U0, V0, UW, h / k);
    let q = g.createRadialGradient(614, 262, 60, 614, 270, 106); q.addColorStop(0, '#0b0b0c'); q.addColorStop(.62, '#101012'); q.addColorStop(.86, '#0a0a0b'); q.addColorStop(1, '#050505'); g.fillStyle = q; g.beginPath(); g.arc(614, 270, 106, 0, 7); g.fill();
    q = g.createRadialGradient(604, 250, 8, 616, 271, 78); q.addColorStop(0, '#12130f'); q.addColorStop(.6, '#0a0b09'); q.addColorStop(1, '#050505'); g.fillStyle = q; g.beginPath(); g.arc(616.6, 271, 77, 0, 7); g.fill();
    // 目盛り：500 回転ごとの点、1000（4 から上は 2000）ごとの線。14 から上は赤
    for (let i = 0; i <= 32; i++) { const r = i / 2, a = ang(r), C = Math.cos(a), S = Math.sin(a), big = r <= 4 ? i % 2 === 0 : i % 4 === 0, red = r >= 14; g.fillStyle = g.strokeStyle = red ? '#e2321c' : '#f2f2ec'; if (big) { g.lineWidth = 2; g.beginPath(); g.moveTo(CX + C * 44.2, CY + S * 44.2); g.lineTo(CX + C * 49, CY + S * 49); g.stroke(); } else { g.beginPath(); g.arc(CX + C * 46.8, CY + S * 46.8, i % 2 ? 1.02 : 1.3, 0, 7); g.fill(); } }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [n, x, y, z] of [[0, 639.5, 331.5, 11.5], [1, 626.6, 335.5, 12.5], [2, 612.4, 337, 12.5], [3, 597.2, 334.6, 12.5], [4, 582, 328, 14], [6, 561.8, 307.2, 15], [8, 553.4, 278.6, 17.5], [10, 560, 250, 17.5], [12, 578.6, 228.4, 17.5], [14, 606.6, 216.4, 17.5], [16, 636, 219.6, 17.5]]) {
      g.font = '600 ' + z + 'px ' + F; g.save(); g.translate(x, y); g.scale(1.08, 1); g.shadowColor = 'rgba(255,110,10,.85)'; g.shadowBlur = 3.2 * k; g.fillStyle = '#ff9d2c'; g.fillText(n, 0, .6); g.shadowBlur = 0; const t = g.createLinearGradient(0, -z * .4, 0, z * .45); t.addColorStop(0, '#ffc65a'); t.addColorStop(.55, '#ffb23c'); t.addColorStop(1, '#ff8a1e'); g.fillStyle = t; g.fillText(n, 0, .6); g.restore(); }
    g.fillStyle = 'rgba(232,232,226,.82)'; g.font = '500 6.6px ' + F; g.textAlign = 'left'; g.fillText('×1000', 571.5, 274.6); g.fillText('r/min', 576, 280.8);
    // 左のボタンの文字、上の警告灯の窓
    for (const [s, y] of [['SEL', 257.2], ['RESET', 274.6]]) { g.fillStyle = '#d9d9d6'; g.beginPath(); g.rect(518.8, y - 3.6, 13.4, 7.2); g.fill(); g.fillStyle = '#17171a'; g.font = '700 5.6px ' + F; g.textAlign = 'center'; g.fillText(s, 525.5, y + .35); }
    return c;
  }
  const lamp = (g, x, y, on, c) => { if (on) { const q = g.createRadialGradient(x, y, .5, x, y, 7); q.addColorStop(0, 'rgba(' + c + ',.55)'); q.addColorStop(1, 'rgba(' + c + ',0)'); g.fillStyle = q; g.fillRect(x - 7, y - 7, 14, 14); } g.fillStyle = on ? 'rgb(' + c + ')' : 'rgba(' + c + ',.10)'; };
  const draw = (g, w, s) => {
    const k = w / UW, h = Math.round(w * 152 / 210); if (!base || base.width !== w) base = dial(w, h); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.drawImage(base, 0, 0); g.setTransform(k, 0, 0, k, -U0 * k, -V0 * k); g.textBaseline = 'middle';
    // 警告灯：N（緑）、ABS（橙）、油圧（赤）、変速の合図（白）
    const red = s.red || 14000, sh = s.ign && s.rpm > red - 700 && (s.rpm > red - 150 ? Date.now() % 160 < 90 : true); g.textAlign = 'center'; g.font = '700 9.4px ' + F; lamp(g, 585, 188.5, s.ign && s.gear === 0, '60,214,120'); g.fillText('N', 585, 189); g.font = '700 7.4px ' + F; lamp(g, 604, 184.3, s.ign && s.abs, '255,166,40'); g.fillText('ABS', 604, 184.8); lamp(g, 625, 184.3, s.ign && s.abs, '255,190,40'); g.fillText('TRC', 625, 184.8); lamp(g, 646, 188.5, s.ign && s.oil, '236,52,36'); g.beginPath(); g.arc(646, 188.5, 2.9, 0, 7); g.fill(); lamp(g, 665, 199, sh, '255,250,240'); g.beginPath(); g.arc(665, 199, 3.4, 0, 7); g.fill();
    // 液晶
    const x0 = 651.2, y0 = 239.6, W = 130.4, H = 67; let q = g.createLinearGradient(x0, y0, x0 + W * .35, y0 + H); if (s.ign) { q.addColorStop(0, '#0f5cb4'); q.addColorStop(.5, '#0b4a9a'); q.addColorStop(1, '#0a3d84'); } else { q.addColorStop(0, '#16202c'); q.addColorStop(1, '#10171f'); } g.fillStyle = q; g.fillRect(x0, y0, W, H);
    if (!s.ign) return; q = g.createRadialGradient(x0 + W * .62, y0 + H * .55, 4, x0 + W * .6, y0 + H * .5, W * .62); q.addColorStop(0, 'rgba(70,150,235,.30)'); q.addColorStop(1, 'rgba(0,10,40,.28)'); g.fillStyle = q; g.fillRect(x0, y0, W, H);
    const ink = '#f4f8ff', gh = 'rgba(255,255,255,.045)', box = (t, x, y, b) => { g.font = '700 5.2px ' + F; g.textAlign = 'left'; const z = g.measureText(t).width; g.fillStyle = ink; if (b) { g.fillRect(x - .9, y - 2.9, z + 1.8, 5.7); g.fillStyle = '#0c4c9e'; } g.fillText(t, x, y + .3); return z; };
    box('TRC', 655, 245.2); box('1', 666.5, 245.2, true); box('ABS', 655, 252.4, s.abs); box('POWER', 655, 259.6); box('F', 670.5, 259.6, true); g.font = '700 5.2px ' + F; g.fillStyle = ink; g.fillText('GEAR', 655, 267);
    if (s.gear === 0) { g.strokeStyle = ink; g.lineWidth = 3.4; g.lineJoin = 'miter'; g.beginPath(); g.moveTo(658, 301.4); g.lineTo(658, 275.4); g.lineTo(671.4, 298.6); g.lineTo(671.4, 271.6); g.stroke(); } else digit(g, 655.6, 271, 30.5, String(s.gear), 4, ink, gh);
    // 過給：棒が右へ伸びる
    g.font = '700 5.4px ' + F; g.fillStyle = ink; g.textAlign = 'left'; g.fillText('BOOST', 682, 245.2); const n = Math.round((s.bst || 0) * 12); for (let i = 0; i < 12; i++) { g.globalAlpha = i < n ? 1 : .16; g.fillRect(682 + i * 3.3, 250, 2.5, 3.6 + i * .36); } g.globalAlpha = 1; g.fillRect(681.6, 259, 40, .7);
    // トリップ、速度
    const t = String(s.trip || '0.0').split('.'), a = t[1] || '0'; number(g, 763.4, 244, 10.6, t[0], 3, 1.5, ink, gh); g.fillStyle = ink; g.fillRect(764.1, 253, 1.6, 1.6); digit(g, 767, 244, 10.6, a[0], 1.5, ink, gh); g.fillStyle = ink; g.font = '700 5px ' + F; g.textAlign = 'right'; g.fillText('km', 780, 259.2); g.textAlign = 'left'; g.fillText('TRIP A', 737, 262.8);
    number(g, 760.5, 271, 30.5, Math.max(0, Math.round(s.kmh || 0)), 3, 4, ink, gh); g.fillStyle = ink; g.font = '700 7px ' + F; g.textAlign = 'right'; g.fillText('km/h', 779.4, 299);
  };
  const shl = s => { const red = s.red || 14000; return s.ign && s.rpm > red - 700 && (s.rpm > red - 150 ? Date.now() % 160 < 90 : true) ? 1 : 0; };
  draw.key = s => [s.ign ? 1 : 0, s.gear, s.abs ? 1 : 0, s.oil ? 1 : 0, shl(s), s.trip, Math.round((s.bst || 0) * 12), Math.max(0, Math.round(s.kmh || 0))].join();
  draw.nd = { f: [U0, V0, UW, UW * 152 / 210], p: [6, 2.5, 2.5, 1], q: [6, 57, 59, 0], s: [1.1, 1.7, .5, 3900], c: [.949, .2, .122], m: 1, at: s => [[CX, CY, ang(Math.max(0, Math.min(16.6, (s.rpm || 0) / 1000)))]] };
  return draw;
})();

  const lamp = window.LSX60.lamp;
  LSX60.add("ninja-h2r", "H2R", { throw: {lever: 0, brake: 0.15, clutch: 0.25, throttle: 1.13, rearBrake: 0.09, shift: 0.15},
    dim: {wheelbase: 1.45, frontRadius: 0.3, rearRadius: 0.325, frontAxle: [0, 0.3, 1.45], rearAxle: [0, 0.325, 0], rake: 24.5, frontWidth: 0.12, rearWidth: 0.2, eyeLook: [0, 0.956, 1.17], tuckEye: [0, 1.13, 0.68], tuckLook: [0, 0.9, 1.3], maxSteer: 0.262, maxDive: 0.06, maxSquat: 0.05, swing: 0.59, eye: [0.0, 1.2292, 0.5544], pp: [642.5, 392.0], view: {pitch: 0.41713, focal: 1280.4, row: 470.4, width: 1536}, arms: {SH: [0.195, 0.9841, 0.4993], POLE: [0.46, -0.8714, -0.1619], YAW: -0.21, ROLL: 0.2, rest: 0, pull: {L: 0.25, R: 0.15}, use: {L: [1, 1, 0, 0], R: [1, 1, 0, 0]}, pose: {L_rest: [[1.94, -0.164, 0.621], [1.857, -0.077, 0.649], [1.615, 0.146, 0.659], [1.015, 0.924, 0.49]], L_pull: [[1.956, -0.5, 0.644], [1.802, -0.466, 0.659], [1.581, -0.411, 0.644], [1.111, -0.054, 0.537]], R_rest: [[1.94, -0.164, 0.621], [1.857, -0.077, 0.649], [1.615, 0.146, 0.659], [1.015, 0.924, 0.49]], R_pull: [[1.963, -0.379, 0.629], [1.853, -0.346, 0.671], [1.645, -0.249, 0.654], [1.065, 0.38, 0.534]]}, X: {L: [0.99904, -0.04353, 0.00396, 0.0518, 0.03063, 0.76189, 0.64699, -0.51743, -0.03118, -0.64624, 0.76249, 0.88103], R: [0.99904, -0.04353, 0.00396, 0.0518, 0.03063, 0.76189, 0.64699, -0.51743, -0.03118, -0.64624, 0.76249, 0.88103]}}} },
    {ride: "H2R_ride", look: "H2R_look", far: "H2R_shadow", eye: [0.0, 1.2292, 0.5544], pitch: 0.41713, pp: [642.5, 392.0], box: [[-0.24, 0.5, 1.06], [0.24, 0.97, 1.52]], cap: 0, match: 1, nite: 1.6, metal: 0, coat: [0.11, 0.20], vmin: 0, dash: [0.7238095238095238, 0.7238095238095238], top: 0.02, rimc: [0.45, 0.44, 0.4], soft: 12, face: faceH2R, lamp: [lamp(33, 42, 20, 7, [.05, 0, 0]), lamp(33, 37, 18, 18, [.10, 0, 0]), lamp(97, 30, 24, 8, [.07, 0, 0])]});
})();
;
/* LX400SF：車種ごとのファイル。lsxr1.js・lsxr1-arms.js・lsxr1-ls60.js のあとに置く（同じ束の最後に足すだけでよい） */
(function () {
  'use strict'; if (!window.LSX60 || !window.LSX60.add) return;
/* LX400SF のメーター：丸い二眼（左 速度・右 回転）と、真ん中の暗い液晶（時計・ギア・トリップ・燃料）。座標は文字盤の mm（原点は二眼の真ん中、右と下が正）。
   g＝描く先、w＝絵の幅、s＝{ rpm 回転数, kmh 速度, spd 針の速度, gear 0=N, trip '12.3', clk '12:34', ign キー, abs ABS 作動中, oil 油圧の警告 } */
const face400 = (() => {
  const F = '"Barlow Condensed","Arial Narrow","Roboto Condensed",sans-serif', X0 = -131, Y0 = -51, W = 262, H = 110, CX = 80.4, R = Math.PI / 180, INK = '#eceeea', AMB = '#d9c98f';
  const SP = [[0, 144.4], [20, 159], [40, 184.7], [60, 212.6], [80, 240.7], [100, 270], [120, 297], [140, 324], [160, 352], [180, 379.7], [190, 393.6]], RP = [[0, 143.3], [2, 164.1], [3, 181.3], [15, 388.2]];
  const at = (T, v) => { let i = 0; while (i < T.length - 2 && v > T[i + 1][0]) i++; const a = T[i], b = T[i + 1]; return (a[1] + (b[1] - a[1]) * (v - a[0]) / (b[0] - a[0])) * R; };
  /* 角の丸い四角ばった数字。w＝幅（高さ 1 に対して） */
  const w0 = .74, G = {
    0: [w0, [[0, .5], [0, 0], [w0, 0], [w0, 1], [0, 1], [0, .5]]], 1: [.34, [[.02, .17], [.34, 0], [.34, 1]]], 2: [w0, [[0, .24], [0, 0], [w0, 0], [w0, .5], [0, .5], [0, 1], [w0, 1]]], 3: [w0, [[0, .2], [0, 0], [w0, 0], [w0, 1], [0, 1], [0, .8]], [[.2, .49], [w0, .49]]], 4: [w0, [[w0 * .74, 1], [w0 * .74, 0], [0, .69], [w0, .69]]],
    5: [w0, [[w0 * .96, 0], [0, 0], [0, .42], [w0, .42], [w0, 1], [0, 1], [0, .8]]], 6: [w0, [[w0 * .94, 0], [0, 0], [0, 1], [w0, 1], [w0, .43], [0, .43]]], 7: [w0 * .92, [[0, 0], [w0 * .92, 0], [w0 * .3, 1]]], 8: [w0, [[.37, .46], [0, .46], [0, 0], [w0, 0], [w0, .46], [.37, .46]], [[.37, .46], [0, .46], [0, 1], [w0, 1], [w0, .46], [.37, .46]]], 9: [w0, [[w0 * .06, 1], [w0, 1], [w0, 0], [0, 0], [0, .57], [w0, .57]]] };
  const soft = { 2: [1, 1, 1, 1, 0], 7: [0], 4: [0, 0], 1: [0] };
  function num(g, t, x, y, h, lw) {
    t = String(t); const gap = .27; let L = -gap; for (const c of t) L += G[c][0] + gap; let q = x - L * h / 2; g.lineWidth = lw; g.lineJoin = 'round'; g.lineCap = 'butt';
    for (const c of t) { G[c].slice(1).forEach(p => { g.beginPath(); g.moveTo(q + p[0][0] * h, y + (p[0][1] - .5) * h); for (let i = 1; i < p.length - 1; i++) { const r = (soft[c] ? soft[c][i - 1] : 1) ? h * .2 : 0; g.arcTo(q + p[i][0] * h, y + (p[i][1] - .5) * h, q + p[i + 1][0] * h, y + (p[i + 1][1] - .5) * h, r); } const e = p[p.length - 1]; g.lineTo(q + e[0] * h, y + (e[1] - .5) * h); g.stroke(); }); q += (G[c][0] + gap) * h; }
  }
  const tick = (g, cx, a, r0, r1, lw) => { const C = Math.cos(a), S = Math.sin(a); g.lineWidth = lw; g.beginPath(); g.moveTo(cx + C * r0, S * r0); g.lineTo(cx + C * r1, S * r1); g.stroke(); };
  const word = (g, t, x, y, h, k, wt) => { g.save(); g.translate(x, y); g.scale(k || 1, 1); g.font = (wt || 600) + ' ' + h + 'px ' + F; g.fillText(t, 0, 0); g.restore(); };
  let base = null;
  /* 動かない所：文字盤と液晶の枠。1 度だけ描いて使い回す */
  function dial(w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), k = w / W; g.scale(k, k); g.translate(-X0, -Y0); g.fillStyle = '#060607'; g.fillRect(X0, Y0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const cx of [-CX, CX]) {
      let q = g.createRadialGradient(cx - 9, -13, 4, cx, 0, 49); q.addColorStop(0, '#1d1e20'); q.addColorStop(.55, '#151618'); q.addColorStop(.88, '#0e0f10'); q.addColorStop(1, '#070708'); g.fillStyle = q; g.beginPath(); g.arc(cx, 0, 49, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.035)'; g.lineWidth = .35; g.beginPath(); g.arc(cx, 0, 47.3, 0, 7); g.stroke(); g.beginPath(); g.arc(cx, 0, 30, 0, 7); g.stroke();
    }
    // 速度：2 km/h ごとの線、10 ごとに長く、20 ごとに太く
    g.strokeStyle = INK; for (let v = 0; v <= 188; v += 2) { const a = at(SP, v), m = v % 20 === 0, n = v % 10 === 0; tick(g, -CX, a, m ? 40.6 : n ? 41.6 : 43.2, 46.4, m ? 1.15 : n ? .8 : .55); }
    for (const [v, x, y] of [[0, -27.6, 28.8], [20, -32, 14.6], [40, -34, -2.5], [60, -28.3, -18.7], [80, -17, -31.2], [100, 0, -36.4], [120, 17.6, -31.2], [140, 28.4, -19.8], [160, 34.6, -3.7], [180, 32.8, 13.6]]) num(g, v, -CX + x, y, 4.35, .92);
    // 回転：200 回転ごとの線。6 から上は明るい帯、13 から上は赤い帯
    const arc = (a, b, r, lw, c) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.arc(CX, 0, r, at(RP, a), at(RP, b)); g.stroke(); }; arc(6, 13, 44.9, 2.9, '#b9bcc0'); arc(13, 15.02, 44.9, 2.9, '#e23a22');
    for (let i = 0; i <= 75; i++) { const v = i / 5, a = at(RP, v), m = i % 5 === 0, red = v > 12.95; if (v > 6.01 && !m) { if (i % 5 === 2 || i % 5 === 3) continue; } g.strokeStyle = v > 6.01 && !m ? 'rgba(14,15,16,.95)' : red ? '#e23a22' : INK; if (v > 6.01 && !m) { tick(g, CX, a, 43.3, 46.5, .5); continue; } tick(g, CX, a, m ? 40.6 : 43.2, 46.4, m ? 1.1 : .5); }
    for (const [v, x, y] of [[0, -29, 29.7], [1, -33.4, 21.6], [2, -36.8, 12], [3, -38.2, .2], [4, -36.2, -11.6], [5, -30.4, -21.8], [6, -22.2, -30], [7, -12, -35.2], [8, -1, -36.6], [9, 9.6, -35.4], [10, 19, -30.6], [11, 26.9, -22.4], [12, 32, -12.7], [13, 34.6, -2], [14, 34.4, 8.7], [15, 30.6, 18.8]]) { g.strokeStyle = INK; num(g, v, CX + x, y, v < 10 ? 4.2 : 3.9, .88); }
    g.fillStyle = INK; word(g, 'km/h', -CX, -19.6, 5.4, 1.22); word(g, '×1000 r/min', CX, -19.4, 3.9, 1.18);
    // 消えている表示灯：うっすら見える印だけ
    lamps(g, { off: 1 }); return c;
  }
  const oil = (g, x, y) => { g.beginPath(); g.moveTo(x - 3, y - .6); g.lineTo(x - 1.6, y + 1.5); g.lineTo(x + 1.6, y + 1.5); g.lineTo(x + 3.6, y - 1.3); g.lineTo(x + 1.4, y - .5); g.lineTo(x - 1.7, y - .5); g.closePath(); g.fill(); g.fillRect(x - .8, y - 1.5, 1.6, .7); g.beginPath(); g.arc(x + 4, y + .7, .55, 0, 7); g.fill(); };
  function lamps(g, s) {
    const L = (on, x, y, c, f) => { if (on) { const q = g.createRadialGradient(x, y, .4, x, y, 7); q.addColorStop(0, 'rgba(' + c + ',.42)'); q.addColorStop(1, 'rgba(' + c + ',0)'); g.fillStyle = q; g.fillRect(x - 7, y - 7, 14, 14); } else if (!s.off) return; g.fillStyle = on ? 'rgb(' + c + ')' : 'rgba(' + c + ',.13)'; f(x, y); };
    g.textAlign = 'center'; g.textBaseline = 'middle'; L(s.n, -CX + 2, 27.6, '70,226,138', (x, y) => word(g, 'N', x, y, 7.4, 1.1, 700)); L(s.abs, -CX + 2, 38.2, '255,168,48', (x, y) => word(g, 'ABS', x, y, 5.2, 1.1, 700)); L(s.oil, CX - 14, 36.6, '240,58,38', (x, y) => oil(g, x, y));
  }
  const clock = () => { const d = new Date(); return d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2); };
  function needle(g, cx, a) {
    const C = Math.cos(a), S = Math.sin(a), P = (d, o) => [cx + C * d - S * o, S * d + C * o], poly = (p, dx, dy) => { g.beginPath(); p.forEach((v, i) => i ? g.lineTo(v[0] + dx, v[1] + dy) : g.moveTo(v[0] + dx, v[1] + dy)); g.closePath(); g.fill(); };
    const N = [P(-15, -1.5), P(-15, 1.5), P(0, 1.75), P(43.6, .72), P(45, 0), P(43.6, -.72), P(0, -1.75)]; g.fillStyle = 'rgba(0,0,0,.5)'; poly(N, .9, 1.5); g.fillStyle = '#f0f0ec'; poly(N, 0, 0); g.fillStyle = 'rgba(0,0,0,.16)'; poly([P(0, .1), P(44, .05), P(43.6, .72), P(0, 1.75)], 0, 0);
  }
  const draw = (g, w, s) => {
    const k = w / W, h = Math.round(w * H / W); if (!base || base.width !== w) base = dial(w, h); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.drawImage(base, 0, 0); g.setTransform(k, 0, 0, k, -X0 * k, -Y0 * k); g.textBaseline = 'middle';
    lamps(g, { n: s.ign && s.gear === 0, abs: s.ign && s.abs, oil: s.oil });
    // 液晶：電源が入ると薄い黄色の字が出る
    const q = g.createLinearGradient(-22, -14, 22, 54); q.addColorStop(0, '#0c0c0b'); q.addColorStop(1, '#070706'); g.fillStyle = q; g.fillRect(-25, -15, 50, 71); g.fillStyle = g.strokeStyle = AMB; g.globalAlpha = s.ign ? 1 : .10; g.textAlign = 'center'; word(g, s.clk || clock(), 1.6, -4.4, 9.6, 1.1);
    g.save(); g.translate(2.4, 11.6); g.transform(1, 0, -.16, 1, 0, 0); if (s.gear === 0 && s.ign) g.fillStyle = '#58dc92'; g.font = '700 17px ' + F; g.fillText(s.gear === 0 ? 'N' : String(s.gear || '-'), 0, .6); g.restore(); g.fillStyle = AMB;
    g.textAlign = 'left'; word(g, 'TRIP', -17, 26.6, 4.6, 1.15); g.textAlign = 'right'; word(g, String(s.trip || '0.0'), 13.6, 35, 10.2, 1.06); word(g, 'km', 18.8, 37, 4.2, 1.05);
    g.lineWidth = .55; for (let i = 0; i < 6; i++) { g.globalAlpha = (s.ign ? 1 : .10) * (i < 5 ? .92 : .22); g.fillRect(-13.4 + i * 4.6, 43.6, 3.9, 4.2); } g.globalAlpha = s.ign ? 1 : .10; g.beginPath(); g.moveTo(-14.2, 49.6); g.lineTo(14.2, 49.6); g.stroke(); g.textAlign = 'center'; word(g, 'E', -17, 46, 5, 1.05, 700); word(g, 'F', 17, 46, 5, 1.05, 700); g.globalAlpha = 1;
  };
  draw.key = s => [s.ign ? 1 : 0, s.gear, s.abs ? 1 : 0, s.oil ? 1 : 0, s.clk, s.trip].join();
  draw.nd = { f: [X0, Y0, W, H], p: [-15, 1.5, 1.75, .72], q: [0, 43.6, 45, 0], s: [.9, 1.5, .5, 2350], c: [.941, .941, .925], at: s => [[-CX, 0, at(SP, Math.max(0, Math.min(188, s.spd === undefined ? s.kmh || 0 : s.spd)))], [CX, 0, at(RP, Math.max(0, Math.min(15.4, (s.rpm || 0) / 1000)))]] };
  return draw;
})();

  const lamp = window.LSX60.lamp;
  LSX60.add("cb400sf-nc42", "LX400SF", { throw: {lever: 0, brake: 0.15, clutch: 0.25, throttle: 1.13, rearBrake: 0.09, shift: 0.15},
    dim: {wheelbase: 1.41, frontRadius: 0.288, rearRadius: 0.312, frontAxle: [0, 0.288, 1.41], rearAxle: [0, 0.312, 0], rake: 25.1, frontWidth: 0.12, rearWidth: 0.16, eyeLook: [0, 0.952, 1.083], tuckEye: [0, 1.245, 0.69], tuckLook: [0, 0.901, 1.24], maxSteer: 0.262, maxDive: 0.06, maxSquat: 0.05, swing: 0.505, eye: [0.0, 1.355, 0.56], pp: [642.5, 392.0], view: {pitch: 0.65624, focal: 1280.4, row: 470.4, width: 1536}, arms: {SH: [0.195, 1.1299, 0.4484], POLE: [0.46, -0.8083, -0.3637], YAW: -0.21, ROLL: 0.2, rest: 0, pull: {L: 0.25, R: 0.15}, use: {L: [1, 1, 0, 0], R: [1, 1, 0, 0]}, pose: {L_rest: [[0.999, 0.293, 0.632], [0.97, 0.403, 0.67], [0.683, 0.814, 0.632], [0.416, 0.946, 0.525]], L_pull: [[1.044, -0.069, 0.62], [1.005, -0.073, 0.665], [0.855, -0.016, 0.666], [0.403, 0.342, 0.518]], R_rest: [[0.999, 0.293, 0.632], [0.97, 0.403, 0.67], [0.683, 0.814, 0.632], [0.416, 0.946, 0.525]], R_pull: [[1.046, 0.041, 0.632], [1.021, 0.068, 0.677], [0.851, 0.214, 0.657], [0.264, 0.881, 0.518]]}, X: {L: [0.94814, -0.11063, -0.29798, 0.41282, 0.22996, 0.88592, 0.40281, -0.31635, 0.21943, -0.45045, 0.86542, 0.41307], R: [0.94814, -0.11063, -0.29798, 0.41282, 0.22996, 0.88592, 0.40281, -0.31635, 0.21943, -0.45045, 0.86542, 0.41307]}}} },
    {ride: "LX400SF_ride", look: "LX400SF_look", far: "LX400SF_shadow", eye: [0.0, 1.355, 0.56], pitch: 0.65624, pp: [642.5, 392.0], box: [[0, -9, 0], [0, -9, 0]], cap: 0, match: 1, nite: 2.0, metal: 0, coat: [0.11, 0.20], vmin: 0, dash: [0.4198473282442748, 0.4198473282442748], mir: [0.172, 0.52, 0.3, 0.87], slv: [0.7, 0.7, 0.73], slvz: 0.62, top: 0.02, rimc: [0.45, 0.44, 0.4], soft: 12, face: face400, lamp: [lamp(33, 42, 20, 7, [.05, 0, 0]), lamp(33, 37, 18, 18, [.10, 0, 0]), lamp(97, 30, 24, 8, [.07, 0, 0])]});
})();
;
